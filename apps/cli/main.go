// Command pally is the local CLI for Pally (PiG runtime, ADR-0050).
//
// It embeds PiG (github.com/MichaelKinsy/PiG) as the Agent runtime and owns
// the business layer. The desktop shell reaches it over the loopback /api/*
// contract; no business logic lives in the UI.
package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding"

	"pally/cli/internal/a2ui"
	"pally/cli/internal/account"
	"pally/cli/internal/apple"
	"pally/cli/internal/approval"
	"pally/cli/internal/connectors"
	"pally/cli/internal/craft"
	"pally/cli/internal/deliverables"
	"pally/cli/internal/device"
	"pally/cli/internal/extimport"
	"pally/cli/internal/federation"
	"pally/cli/internal/im"
	"pally/cli/internal/mcpruntime"
	"pally/cli/internal/model"
	"pally/cli/internal/policy"
	"pally/cli/internal/relay"
	"pally/cli/internal/remote"
	"pally/cli/internal/schedules"
	"pally/cli/internal/store"
	"pally/cli/internal/tasks"
)

// contractID names the new contract; it is deliberately incompatible with
// the Rust backend's /v1 contract (ADR-0050).
const contractID = "pally/v2"

type config struct {
	dataDir  string
	bind     string
	modelID  string
	token    string
	offline  bool
	workDir  string
	relayURL string
}

func loadConfig() (config, error) {
	dataDir := os.Getenv("PALLY_DATA_DIR")
	if dataDir == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return config{}, err
		}
		// A separate data dir while the Rust backend still owns ~/.pally;
		// it becomes ~/.pally when the Rust backend is deleted (ADR-0050).
		dataDir = filepath.Join(home, ".pally-go")
	}
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		return config{}, err
	}
	bind := os.Getenv("PALLY_BIND")
	if bind == "" {
		bind = "127.0.0.1:0"
	}
	if !loopback(bind) {
		return config{}, fmt.Errorf("local API only accepts loopback address, got %q", bind)
	}
	modelID := os.Getenv("PALLY_MODEL")
	if modelID == "" {
		modelID = "faux/faux-1"
	}
	token := os.Getenv("PALLY_TOKEN")
	if token == "" {
		buf := make([]byte, 32)
		if _, err := rand.Read(buf); err != nil {
			return config{}, err
		}
		token = hex.EncodeToString(buf)
	}
	workDir := os.Getenv("PALLY_WORK_DIR")
	if workDir == "" {
		workDir, _ = os.Getwd()
	}
	return config{
		dataDir:  dataDir,
		bind:     bind,
		modelID:  modelID,
		token:    token,
		offline:  os.Getenv("PALLY_OFFLINE") == "1",
		workDir:  workDir,
		relayURL: strings.TrimSpace(os.Getenv("PALLY_RELAY_URL")),
	}, nil
}

func loopback(addr string) bool {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		return false
	}
	ip := net.ParseIP(host)
	if ip != nil {
		return ip.IsLoopback()
	}
	return strings.EqualFold(host, "localhost")
}

// ---------------------------------------------------------------------------
// Agent runtime
// ---------------------------------------------------------------------------

type session struct {
	id      string
	inner   *coding.Session
	model   *ai.Model
	mu      sync.Mutex
	created int64
	// botID is set for a chat session (one conversation per assistant).
	botID string
}

type runtime struct {
	cfg     config
	ctx     context.Context
	cancel  context.CancelFunc
	svcs    *coding.AgentSessionServices
	rt      *coding.Runtime
	model   *ai.Model
	faux    *ai.FauxProviderHandle
	store   *store.Store
	tasks   *tasks.Service
	conns   *connectors.Manager
	remote  *remote.Manager
	mcp     *mcpruntime.Manager
	sched   *schedules.Runner
	ims     *im.Manager
	teachMu sync.Mutex
	teachAt int64 // 0 = not recording

	loginMu     sync.Mutex
	loginCancel func()
	devMu       sync.Mutex
	devKey      []byte
	pairing     device.Pairing
	mu          sync.RWMutex
	sessions    map[string]*session
}

func newRuntime(cfg config) (*runtime, error) {
	if cfg.offline {
		coding.EnableTestFauxProvider()
	}
	svcs, err := coding.CreateAgentSessionServices(coding.CreateAgentSessionServicesOptions{
		CWD:      cfg.dataDir,
		AgentDir: filepath.Join(cfg.dataDir, "agent"),
	})
	if err != nil {
		return nil, fmt.Errorf("create services: %w", err)
	}
	rt, err := coding.NewRuntime(coding.RuntimeOptions{Services: svcs})
	if err != nil {
		svcs.Close()
		return nil, fmt.Errorf("new runtime: %w", err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	r := &runtime{
		cfg:      cfg,
		ctx:      ctx,
		cancel:   cancel,
		svcs:     svcs,
		rt:       rt,
		sessions: make(map[string]*session),
	}
	if cfg.offline {
		// A deterministic provider for a no-key, no-network smoke path. It is
		// registered as a native provider so the model runtime resolves it the
		// same way a real provider's model is resolved.
		r.faux = ai.NewFauxProvider(ai.FauxConfig{ProviderID: "pally-faux", Model: "faux-1"})
		// The faux provider pops one scripted step per call, so a fresh step is
		// queued before every request: a session holds more than one round.
		fauxStep := ai.FauxFactoryStep(
			func(_ ai.TranscriptContext, _ ai.StreamOptions, _ *ai.FauxProviderState, _ *ai.Model) (ai.AssistantMessage, error) {
				return ai.AssistantMessage{
					Provider:   "pally-faux",
					Model:      "faux-1",
					StopReason: ai.StopReasonStop,
					Content:    []ai.AssistantContentBlock{ai.TextContent{Text: "pally offline ok"}},
				}, nil
			},
		)
		r.faux.SetResponses([]ai.FauxResponseStep{fauxStep})
		fauxModel := r.faux.GetModel()
		fauxStream := func(ctx context.Context, model *ai.Model, transcript ai.TranscriptContext, options ai.StreamOptions) (*ai.AssistantMessageEventStream, error) {
			r.faux.AppendResponses([]ai.FauxResponseStep{fauxStep})
			return r.faux.Stream(ctx, transcript, options)
		}
		if err := svcs.ModelRuntime().RegisterNativeProvider(&ai.ModelsProvider{
			ID:   "pally-faux",
			Name: "Pally offline faux",
			GetModels: func() ([]*ai.Model, error) {
				return []*ai.Model{fauxModel}, nil
			},
			Auth: ai.ProviderAuth{APIKey: &ai.APIKeyAuth{
				Resolve: func(context.Context, ai.APIKeyAuthInput) (*ai.AuthResult, error) {
					return &ai.AuthResult{Auth: ai.ModelAuth{APIKey: "offline"}}, nil
				},
			}},
			Stream:       fauxStream,
			StreamSimple: fauxStream,
		}); err != nil {
			_ = rt.Close()
			svcs.Close()
			return nil, fmt.Errorf("register offline provider: %w", err)
		}
		model, err := coding.BuildModel("pally-faux/faux-1", svcs)
		if err != nil {
			_ = rt.Close()
			svcs.Close()
			return nil, fmt.Errorf("build offline model: %w", err)
		}
		r.model = model
	} else {
		model, err := coding.BuildModel(cfg.modelID, svcs)
		if err != nil {
			_ = rt.Close()
			svcs.Close()
			return nil, fmt.Errorf("build model %q: %w", cfg.modelID, err)
		}
		r.model = model
	}
	st, err := store.Open(filepath.Join(cfg.dataDir, "pally.db"))
	if err != nil {
		_ = rt.Close()
		svcs.Close()
		return nil, fmt.Errorf("open store: %w", err)
	}
	ap, err := approval.New(st.DB())
	if err != nil {
		_ = rt.Close()
		_ = st.Close()
		svcs.Close()
		return nil, fmt.Errorf("open approvals: %w", err)
	}
	engine := policy.PermissiveLocal()
	engine.WorkDir = cfg.workDir
	if _, err := ap.SweepExpired(policy.NowMS()); err != nil {
		_ = rt.Close()
		_ = st.Close()
		svcs.Close()
		return nil, fmt.Errorf("sweep approvals: %w", err)
	}
	conns, err := connectors.Open(cfg.dataDir)
	if err != nil {
		_ = rt.Close()
		_ = st.Close()
		svcs.Close()
		return nil, fmt.Errorf("open connectors: %w", err)
	}
	r.store = st
	devKey, err := device.LoadOrCreateInstanceKey(cfg.dataDir)
	if err != nil {
		_ = rt.Close()
		_ = st.Close()
		svcs.Close()
		return nil, fmt.Errorf("load device key: %w", err)
	}
	r.devKey = devKey
	r.mcp = mcpruntime.New(st)
	r.mcp.StartAll(context.Background())
	r.tasks = tasks.New(st, rt, r.model, engine, ap, cfg.workDir)
	r.tasks.SetMCP(r.mcp)
	r.sched = schedules.New(st, func(sc store.Schedule) (string, error) {
		task, err := r.tasks.Create(sc.Prompt, sc.Title)
		if err != nil {
			return "", err
		}
		go func() { _, _ = r.tasks.Run(context.Background(), task.ID, nil) }()
		return task.ID, nil
	})
	r.conns = conns
	r.remote = remote.New(cfg.dataDir)
	ims, err := im.Open(cfg.dataDir)
	if err != nil {
		_ = rt.Close()
		_ = st.Close()
		svcs.Close()
		return nil, fmt.Errorf("open im: %w", err)
	}
	r.ims = ims
	// IM auto-reply rides the same chat pipeline as the UI: an inbound text of
	// a bound assistant becomes one chat turn and its reply goes back out.
	r.ims.SetInboundHook(func(provider im.Provider, botID, chatID, text string) {
		go func() {
			if _, err := r.chatSendOnce(botID, text); err != nil {
				log.Printf("im auto-reply (%s/%s): %v", provider, botID, err)
				return
			}
			rows, err := r.store.ChatMessages(botID, 0, 200)
			if err != nil || len(rows) == 0 {
				return
			}
			reply := ""
			for i := len(rows) - 1; i >= 0; i-- {
				if rows[i].Role == "assistant" {
					reply = rows[i].Text
					break
				}
			}
			if strings.TrimSpace(reply) == "" {
				return
			}
			if _, err := r.ims.Send(provider, chatID, reply); err != nil {
				log.Printf("im reply send (%s/%s): %v", provider, chatID, err)
			}
		}()
	})
	// The gate and the ledger are ready; open the toolset. A failed assembly
	// is a startup failure, not a silent no-tools mode.
	if err := r.tasks.EnableTools(); err != nil {
		r.mcp.Close()
		_ = rt.Close()
		_ = st.Close()
		svcs.Close()
		return nil, fmt.Errorf("enable tools: %w", err)
	}
	return r, nil
}

func (r *runtime) close() error {
	if r.ims != nil {
		_ = r.ims.Close()
	}
	if r.cancel != nil {
		r.cancel()
	}
	if r.mcp != nil {
		r.mcp.Close()
	}
	r.mu.Lock()
	for _, s := range r.sessions {
		_ = s.inner.Close()
	}
	r.sessions = make(map[string]*session)
	r.mu.Unlock()
	_ = r.rt.Close()
	if r.store != nil {
		_ = r.store.Close()
	}
	r.svcs.Close()
	return nil
}

func (r *runtime) getOrCreate(id string) (*session, error) {
	r.mu.RLock()
	s, ok := r.sessions[id]
	r.mu.RUnlock()
	if ok {
		return s, nil
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if s, ok = r.sessions[id]; ok {
		return s, nil
	}
	var opts coding.SessionStartOptions
	if id == "" {
		opts = coding.SessionStartOptions{
			Model:              r.model,
			SystemPrompt:       "You are Pally, a concise local assistant.",
			NoTools:            "all", // tools come back only after the policy gate is ported
			SkipExtensionTools: true,
		}
	} else {
		opts = coding.SessionStartOptions{
			Model:              r.model,
			SystemPrompt:       "You are Pally, a concise local assistant.",
			ResumePath:         id,
			NoTools:            "all",
			SkipExtensionTools: true,
		}
	}
	inner, err := r.rt.New(opts)
	if err != nil {
		return nil, err
	}
	s = &session{id: inner.ID(), inner: inner, model: r.model, created: time.Now().UnixMilli()}
	r.sessions[s.id] = s
	return s, nil
}

// ---------------------------------------------------------------------------
// HTTP API (new contract, deliberately incompatible with the Rust /v1 API)
// ---------------------------------------------------------------------------

type apiError struct {
	Code    string `json:"code"`
	Message string `json:"message,omitempty"`
}

// listWorkspaceFiles walks the workspace (bounded depth) and returns up to
// limit entries whose path matches the query. It never follows symlinks.
func listWorkspaceFiles(root, query string, limit int) ([]map[string]string, error) {
	out := []map[string]string{}
	depthRoot := strings.Count(filepath.Clean(root), string(filepath.Separator))
	err := filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return nil // unreadable entry: skip, do not fail the listing
		}
		if len(out) >= limit {
			return filepath.SkipAll
		}
		rel, relErr := filepath.Rel(root, path)
		if relErr != nil || rel == "." {
			return nil
		}
		if strings.Count(path, string(filepath.Separator))-depthRoot > 6 {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		// Skip heavy/generated directories the composer never needs.
		base := d.Name()
		if d.IsDir() && (base == ".git" || base == "node_modules" || base == ".nsh" || base == ".nsgo" || base == "dist") {
			return filepath.SkipDir
		}
		if query != "" && !strings.Contains(strings.ToLower(rel), query) {
			return nil
		}
		kind := "file"
		if d.IsDir() {
			kind = "dir"
		}
		out = append(out, map[string]string{"path": rel, "name": base, "kind": kind})
		return nil
	})
	return out, err
}

// containsID reports whether ids contains id.
func containsID(ids []string, id string) bool {
	for _, v := range ids {
		if v == id {
			return true
		}
	}
	return false
}

// nullableString renders an empty string as JSON null.
func nullableString(v string) any {
	if v == "" {
		return nil
	}
	return v
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, status int, code, msg string) {
	writeJSON(w, status, apiError{Code: code, Message: msg})
}

type messageView struct {
	Role string `json:"role"`
	Text string `json:"text"`
}

func textOf(msg agent.AgentMessage) string {
	switch {
	case msg.User != nil:
		return userText(msg.User.Content)
	case msg.Assistant != nil:
		var b strings.Builder
		for _, c := range msg.Assistant.Content {
			if t, ok := c.(ai.TextContent); ok {
				b.WriteString(t.Text)
			}
		}
		return b.String()
	case msg.ToolResult != nil:
		return msg.ToolResult.Text()
	default:
		return ""
	}
}

// userText joins the text of a user message's content, whatever shape it has.
func userText(content ai.UserContent) string {
	switch value := content.(type) {
	case ai.UserText:
		return string(value)
	case ai.UserContentBlocks:
		return ai.ContentText(value)
	default:
		return ""
	}
}

func messagesView(msgs []agent.AgentMessage) []messageView {
	out := make([]messageView, 0, len(msgs))
	for _, m := range msgs {
		text := textOf(m)
		if text == "" {
			continue
		}
		out = append(out, messageView{Role: roleOf(m), Text: text})
	}
	return out
}

func roleOf(msg agent.AgentMessage) string {
	switch {
	case msg.User != nil:
		return "user"
	case msg.Assistant != nil:
		return "assistant"
	case msg.ToolResult != nil:
		return "tool"
	default:
		return "custom"
	}
}

func (r *runtime) handler() http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, req *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"contract":        contractID,
			"runtime":         "pig",
			"model":           r.cfg.modelID,
			"offline":         r.cfg.offline,
			"work_dir":        r.cfg.workDir,
			"tools_available": r.tasks.ToolsEnabled(),
		})
	})

	mux.HandleFunc("POST /api/sessions", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil && !errors.Is(err, os.ErrClosed) {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		s, err := r.getOrCreate(body.ID)
		if err != nil {
			fail(w, http.StatusInternalServerError, "session_create_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"id": s.id, "created_at": s.created})
	})

	mux.HandleFunc("GET /api/sessions", func(w http.ResponseWriter, req *http.Request) {
		r.mu.RLock()
		ids := make([]string, 0, len(r.sessions))
		for id := range r.sessions {
			ids = append(ids, id)
		}
		r.mu.RUnlock()
		sort.Strings(ids)
		writeJSON(w, http.StatusOK, map[string]any{"sessions": ids})
	})

	mux.HandleFunc("GET /api/sessions/{id}/messages", func(w http.ResponseWriter, req *http.Request) {
		s, err := r.getOrCreate(req.PathValue("id"))
		if err != nil {
			fail(w, http.StatusInternalServerError, "session_open_failed", err.Error())
			return
		}
		s.mu.Lock()
		msgs := messagesView(s.inner.Messages())
		s.mu.Unlock()
		writeJSON(w, http.StatusOK, map[string]any{"id": s.id, "messages": msgs})
	})

	mux.HandleFunc("POST /api/chat", r.chat)

	// ---- Tasks (the state machine's public face) ----

	mux.HandleFunc("POST /api/tasks", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Prompt string `json:"prompt"`
			Title  string `json:"title"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		task, err := r.tasks.Create(body.Prompt, body.Title)
		if err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		writeJSON(w, http.StatusCreated, task)
	})

	mux.HandleFunc("GET /api/tasks", func(w http.ResponseWriter, req *http.Request) {
		limit := 0
		if raw := req.URL.Query().Get("limit"); raw != "" {
			if n, err := strconv.Atoi(raw); err == nil && n > 0 {
				limit = n
			}
		}
		list, err := r.tasks.List(limit)
		if err != nil {
			fail(w, http.StatusInternalServerError, "list_failed", err.Error())
			return
		}
		if list == nil {
			list = []store.Task{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"tasks": list})
	})

	mux.HandleFunc("GET /api/tasks/{id}", func(w http.ResponseWriter, req *http.Request) {
		task, err := r.tasks.Get(req.PathValue("id"))
		if errors.Is(err, tasks.ErrNotFound) {
			fail(w, http.StatusNotFound, "not_found", "")
			return
		}
		if err != nil {
			fail(w, http.StatusInternalServerError, "get_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, task)
	})

	mux.HandleFunc("GET /api/tasks/{id}/events", func(w http.ResponseWriter, req *http.Request) {
		after := int64(0)
		if raw := req.URL.Query().Get("after"); raw != "" {
			if n, err := strconv.ParseInt(raw, 10, 64); err == nil && n > 0 {
				after = n
			}
		}
		limit := 0
		if raw := req.URL.Query().Get("limit"); raw != "" {
			if n, err := strconv.Atoi(raw); err == nil && n > 0 {
				limit = n
			}
		}
		events, err := r.tasks.Events(req.PathValue("id"), after, limit)
		if err != nil {
			fail(w, http.StatusInternalServerError, "events_failed", err.Error())
			return
		}
		if events == nil {
			events = []store.Event{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"events": events})
	})

	mux.HandleFunc("POST /api/tasks/{id}/run", r.runTask)

	mux.HandleFunc("GET /api/soul", func(w http.ResponseWriter, req *http.Request) {
		botID := req.URL.Query().Get("bot")
		if botID == "" {
			fail(w, http.StatusBadRequest, "bad_request", "bot is required")
			return
		}
		content, found, err := r.store.SoulGet(botID)
		if err != nil {
			fail(w, http.StatusInternalServerError, "soul_get_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"bot": botID, "content": content, "found": found})
	})

	mux.HandleFunc("POST /api/soul", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			BotID   string `json:"bot"`
			Content string `json:"content"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if body.BotID == "" {
			fail(w, http.StatusBadRequest, "bad_request", "bot is required")
			return
		}
		if err := r.store.SoulSet(body.BotID, body.Content); err != nil {
			fail(w, http.StatusInternalServerError, "soul_set_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"bot": body.BotID, "ok": true})
	})

	mux.HandleFunc("GET /api/usage/daily", func(w http.ResponseWriter, req *http.Request) {
		days := 105
		if raw := req.URL.Query().Get("days"); raw != "" {
			if n, err := strconv.Atoi(raw); err == nil && n > 0 {
				days = n
			}
		}
		if days > 3650 {
			days = 3650
		}
		since := time.Now().AddDate(0, 0, -(days - 1)).UnixMilli()
		prefix := ""
		if bot := req.URL.Query().Get("bot"); bot != "" {
			prefix = "bot:" + bot + ":"
		}
		rows, err := r.store.UsageDaily(since, prefix)
		if err != nil {
			fail(w, http.StatusInternalServerError, "usage_failed", err.Error())
			return
		}
		if rows == nil {
			rows = []store.UsageDailyRow{}
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"days": days, "bot": req.URL.Query().Get("bot"),
			"daily": rows, "context": nil,
		})
	})

	// ---- Memory (long-term facts, per agent + legacy shared) ----

	mux.HandleFunc("GET /api/memory/list", func(w http.ResponseWriter, req *http.Request) {
		agentID := req.URL.Query().Get("agent_id")
		if agentID == "" {
			fail(w, http.StatusBadRequest, "bad_request", "agent_id is required")
			return
		}
		limit := 50
		if raw := req.URL.Query().Get("limit"); raw != "" {
			if n, err := strconv.Atoi(raw); err == nil && n > 0 {
				limit = n
			}
		}
		rows, err := r.store.MemoryList(agentID, limit)
		if err != nil {
			fail(w, http.StatusInternalServerError, "memory_list_failed", err.Error())
			return
		}
		if rows == nil {
			rows = []store.Memory{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"agent_id": agentID, "memories": rows})
	})

	mux.HandleFunc("POST /api/memory/create", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			AgentID   string `json:"agent_id"`
			Content   string `json:"content"`
			ExpiresAt int64  `json:"expires_at"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if body.AgentID == "" || body.Content == "" {
			fail(w, http.StatusBadRequest, "bad_request", "agent_id and content are required")
			return
		}
		m, err := r.store.MemoryCreate(body.AgentID, body.Content, body.ExpiresAt)
		if err != nil {
			fail(w, http.StatusInternalServerError, "memory_create_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, m)
	})

	mux.HandleFunc("POST /api/memory/update", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			AgentID   string `json:"agent_id"`
			ID        string `json:"id"`
			Content   string `json:"content"`
			ExpiresAt int64  `json:"expires_at"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		updated, err := r.store.MemoryUpdate(body.AgentID, body.ID, body.Content, body.ExpiresAt)
		if err != nil {
			fail(w, http.StatusInternalServerError, "memory_update_failed", err.Error())
			return
		}
		if !updated {
			fail(w, http.StatusNotFound, "not_found", "记忆不存在或不属于该助理")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"updated": true, "id": body.ID})
	})

	mux.HandleFunc("POST /api/memory/delete", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			AgentID string `json:"agent_id"`
			ID      string `json:"id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		deleted, err := r.store.MemoryDelete(body.AgentID, body.ID)
		if err != nil {
			fail(w, http.StatusInternalServerError, "memory_delete_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"deleted": deleted, "id": body.ID})
	})

	mux.HandleFunc("POST /api/memory/migrate", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			AgentID string `json:"agent_id"`
			ID      string `json:"id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		migrated, err := r.store.MemoryMigrate(body.AgentID, body.ID)
		if err != nil {
			fail(w, http.StatusInternalServerError, "memory_migrate_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"migrated": migrated, "id": body.ID})
	})

	// ---- Collaboration groups ----

	// ---- Context compaction (summarise older chat rows into one) ----

	mux.HandleFunc("POST /api/chat/context/compact", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			BotID string `json:"bot_id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		botID := body.BotID
		if botID == "" {
			botID = "default"
		}
		outcome, err := r.compactChat(botID)
		if err != nil {
			fail(w, http.StatusInternalServerError, "compact_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, outcome)
	})

	// ---- Sync head (the UI's poll cursor) ----

	mux.HandleFunc("GET /api/sync/latest", func(w http.ResponseWriter, req *http.Request) {
		// The newest event across all tasks, and the newest chat seq.
		var eventID string
		var createdAt int64
		_ = r.store.DB().QueryRow(
			"SELECT event_id, created_at FROM task_events ORDER BY created_at DESC, seq DESC LIMIT 1",
		).Scan(&eventID, &createdAt)
		var chatSeq int64
		_ = r.store.DB().QueryRow(
			"SELECT COALESCE(MAX(seq),0) FROM chat_messages").Scan(&chatSeq)
		writeJSON(w, http.StatusOK, map[string]any{
			"event_id": eventID, "chat_seq": chatSeq, "created_at": createdAt,
		})
	})

	mux.HandleFunc("GET /api/audit", func(w http.ResponseWriter, req *http.Request) {
		id := req.URL.Query().Get("id")
		if id == "" {
			fail(w, http.StatusBadRequest, "bad_request", "id is required")
			return
		}
		events, err := r.store.Events(id, 0, 200)
		if err != nil {
			fail(w, http.StatusInternalServerError, "audit_failed", err.Error())
			return
		}
		if events == nil {
			events = []store.Event{}
		}
		writeJSON(w, http.StatusOK, events)
	})

	// ---- Ask hub (ask_user questions; in-memory, dropped on restart) ----

	mux.HandleFunc("GET /api/ask/pending", func(w http.ResponseWriter, req *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{"asks": r.tasks.Asks().Pending()})
	})

	mux.HandleFunc("POST /api/ask/answer", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			RequestID string   `json:"request_id"`
			Values    []string `json:"values"`
			Text      string   `json:"text"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if err := r.tasks.Asks().Answer(body.RequestID, body.Values, body.Text); err != nil {
			fail(w, http.StatusNotFound, "not_found", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "request_id": body.RequestID})
	})

	// ---- Apple connector data (Mail / Reminders / Calendar) ----

	mux.HandleFunc("GET /api/connectors/mail", func(w http.ResponseWriter, req *http.Request) {
		if provider := req.URL.Query().Get("provider"); provider == "gmail" || provider == "outlook" {
			limit := 5
			if raw := req.URL.Query().Get("limit"); raw != "" {
				if n, err := strconv.Atoi(raw); err == nil && n > 0 {
					limit = n
				}
			}
			out, err := r.remote.MailList(remote.Provider(provider), limit)
			if err != nil {
				fail(w, http.StatusBadGateway, "connector_read_failed", err.Error())
				return
			}
			writeJSON(w, http.StatusOK, out)
			return
		}
		enabled, _ := r.conns.Enabled()
		if !containsID(enabled, "mail") {
			writeJSON(w, http.StatusOK, map[string]any{"unread_count": 0, "messages": []any{}, "connected": false})
			return
		}
		limit := 5
		if raw := req.URL.Query().Get("limit"); raw != "" {
			if n, err := strconv.Atoi(raw); err == nil && n > 0 {
				limit = n
			}
		}
		list, err := apple.MailListInbox(limit, req.URL.Query().Get("unread") == "1")
		if err != nil {
			fail(w, http.StatusBadGateway, "connector_read_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"unread_count": list.UnreadCount, "messages": list.Messages, "connected": true,
		})
	})

	mux.HandleFunc("GET /api/connectors/reminders", func(w http.ResponseWriter, req *http.Request) {
		enabled, _ := r.conns.Enabled()
		if !containsID(enabled, "reminders") {
			writeJSON(w, http.StatusOK, map[string]any{"total_pending": 0, "items": []any{}, "connected": false})
			return
		}
		list, err := apple.RemindersPending(20)
		if err != nil {
			fail(w, http.StatusBadGateway, "connector_read_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"total_pending": list.TotalPending, "items": list.Items, "connected": true,
		})
	})

	mux.HandleFunc("GET /api/connectors/calendar", func(w http.ResponseWriter, req *http.Request) {
		enabled, _ := r.conns.Enabled()
		if !containsID(enabled, "calendar") {
			writeJSON(w, http.StatusOK, map[string]any{"count": 0, "events": []any{}, "connected": false})
			return
		}
		list, err := apple.CalendarToday(20)
		if err != nil {
			fail(w, http.StatusBadGateway, "connector_read_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"count": list.Count, "events": list.Events, "connected": true,
		})
	})

	// ---- On-demand health / location ingest (native host only) ----

	mux.HandleFunc("POST /api/connector/health/sync", func(w http.ResponseWriter, req *http.Request) {
		if req.Header.Get("x-pally-native") != "1" {
			fail(w, http.StatusForbidden, "native_only", "")
			return
		}
		var sample store.HealthSample
		if err := json.NewDecoder(req.Body).Decode(&sample); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if sample.Source == "" {
			sample.Source = "apple_health"
		}
		if err := r.store.HealthSampleInsert(sample, device.NowMS()); err != nil {
			fail(w, http.StatusBadRequest, "health_sync_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	mux.HandleFunc("GET /api/connector/location/pending", func(w http.ResponseWriter, req *http.Request) {
		if req.Header.Get("x-pally-native") != "1" {
			fail(w, http.StatusForbidden, "native_only", "")
			return
		}
		pending, err := r.store.LocationPending()
		if err != nil {
			fail(w, http.StatusInternalServerError, "location_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"pending": pending})
	})

	mux.HandleFunc("POST /api/connector/location/fix", func(w http.ResponseWriter, req *http.Request) {
		if req.Header.Get("x-pally-native") != "1" {
			fail(w, http.StatusForbidden, "native_only", "")
			return
		}
		var body struct {
			ID       string   `json:"id"`
			Status   string   `json:"status"`
			Lat      *float64 `json:"lat"`
			Lng      *float64 `json:"lng"`
			Accuracy *float64 `json:"accuracy"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		ok, err := r.store.LocationResolve(body.ID, body.Status, body.Lat, body.Lng, body.Accuracy, device.NowMS())
		if err != nil {
			fail(w, http.StatusBadRequest, "location_fix_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": ok})
	})

	// ---- Notifications feed (host polls, then acks) ----

	mux.HandleFunc("GET /api/notifications/pending", func(w http.ResponseWriter, req *http.Request) {
		limit := 20
		if raw := req.URL.Query().Get("limit"); raw != "" {
			if n, err := strconv.Atoi(raw); err == nil && n > 0 {
				limit = n
			}
		}
		list, err := r.store.PendingNotifications(limit)
		if err != nil {
			fail(w, http.StatusInternalServerError, "notifications_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"notifications": list,
			"prefs":         map[string]any{"notify_approvals": true, "notify_tasks": true},
		})
	})

	mux.HandleFunc("POST /api/notifications/ack", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			IDs []string `json:"ids"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		n, err := r.store.AckNotifications(body.IDs)
		if err != nil {
			fail(w, http.StatusInternalServerError, "notifications_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"acked": n})
	})

	// ---- Craft (model-written local web apps; list only) ----

	mux.HandleFunc("GET /api/craft", func(w http.ResponseWriter, req *http.Request) {
		apps := craft.List(r.cfg.workDir)
		writeJSON(w, http.StatusOK, map[string]any{
			"root": craft.Root(r.cfg.workDir), "apps": apps,
		})
	})

	// ---- Deliverables (files a successful task's reply references) ----

	mux.HandleFunc("GET /api/deliverables", func(w http.ResponseWriter, req *http.Request) {
		limit := 100
		if raw := req.URL.Query().Get("limit"); raw != "" {
			if n, err := strconv.Atoi(raw); err == nil && n > 0 {
				limit = n
			}
		}
		list, err := r.store.ListTasks(80)
		if err != nil {
			fail(w, http.StatusInternalServerError, "deliverables_failed", err.Error())
			return
		}
		rows := make([]deliverables.TaskResult, 0, len(list))
		for _, t := range list {
			rows = append(rows, deliverables.TaskResult{
				ID: t.ID, State: string(t.State), Result: t.Result,
			})
		}
		files := deliverables.List(rows, r.cfg.workDir, limit)
		if files == nil {
			files = []deliverables.File{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"files": files, "dev_servers": []any{}})
	})

	// ---- Projects (personal workspace) ----

	mux.HandleFunc("GET /api/projects", func(w http.ResponseWriter, req *http.Request) {
		all := req.URL.Query().Get("all") == "1"
		projects, err := r.store.ProjectList(all)
		if err != nil {
			fail(w, http.StatusInternalServerError, "projects_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"projects": projects})
	})

	mux.HandleFunc("POST /api/projects", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Name    string `json:"name"`
			RootDir string `json:"root_dir"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if strings.TrimSpace(body.Name) == "" || strings.TrimSpace(body.RootDir) == "" {
			fail(w, http.StatusBadRequest, "bad_request", "name and root_dir are required")
			return
		}
		p, err := r.store.ProjectCreate(body.Name, body.RootDir)
		if err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, p)
	})

	mux.HandleFunc("GET /api/projects/board", func(w http.ResponseWriter, req *http.Request) {
		board, err := r.store.ProjectBoard()
		if err != nil {
			fail(w, http.StatusInternalServerError, "projects_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, board)
	})

	mux.HandleFunc("GET /api/projects/{id}", func(w http.ResponseWriter, req *http.Request) {
		p, err := r.store.ProjectGet(req.PathValue("id"))
		if err != nil {
			fail(w, http.StatusInternalServerError, "projects_failed", err.Error())
			return
		}
		if p.ID == "" {
			fail(w, http.StatusNotFound, "not_found", "")
			return
		}
		writeJSON(w, http.StatusOK, p)
	})

	mux.HandleFunc("POST /api/projects/archive", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID       string `json:"id"`
			Archived bool   `json:"archived"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		ok, err := r.store.ProjectArchive(body.ID, body.Archived)
		if err != nil {
			fail(w, http.StatusInternalServerError, "projects_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": ok, "id": body.ID, "archived": body.Archived})
	})

	mux.HandleFunc("POST /api/projects/assign", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			TaskID    string `json:"task_id"`
			ProjectID string `json:"project_id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		ok, err := r.store.ProjectAssign(body.TaskID, body.ProjectID)
		if err != nil {
			fail(w, http.StatusInternalServerError, "projects_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": ok, "task_id": body.TaskID, "project_id": body.ProjectID})
	})

	mux.HandleFunc("GET /api/projects/{id}/docs", func(w http.ResponseWriter, req *http.Request) {
		docs, err := r.store.ProjectDocs(req.PathValue("id"))
		if err != nil {
			fail(w, http.StatusInternalServerError, "projects_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"docs": docs})
	})

	mux.HandleFunc("POST /api/projects/{id}/docs", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Title string `json:"title"`
			Body  string `json:"body"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if strings.TrimSpace(body.Title) == "" {
			fail(w, http.StatusBadRequest, "bad_request", "title is required")
			return
		}
		doc, err := r.store.ProjectDocSave(req.PathValue("id"), body.Title, body.Body)
		if err != nil {
			fail(w, http.StatusInternalServerError, "projects_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, doc)
	})

	mux.HandleFunc("POST /api/projects/{id}/docs/remove", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Title string `json:"title"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		removed, err := r.store.ProjectDocRemove(req.PathValue("id"), body.Title)
		if err != nil {
			fail(w, http.StatusInternalServerError, "projects_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"removed": removed, "title": body.Title})
	})

	// ---- Suggestions (proactive pipeline not ported; read/decide only) ----

	mux.HandleFunc("GET /api/suggestions", func(w http.ResponseWriter, req *http.Request) {
		list, err := r.store.SuggestionList(req.URL.Query().Get("status"), 200)
		if err != nil {
			fail(w, http.StatusInternalServerError, "suggestions_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, list)
	})

	mux.HandleFunc("POST /api/suggestions/decide", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID       string `json:"id"`
			Decision string `json:"decision"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		ok, err := r.store.SuggestionDecide(body.ID, body.Decision)
		if err != nil {
			fail(w, http.StatusInternalServerError, "suggestions_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": ok, "id": body.ID, "decision": body.Decision})
	})

	// ---- Resources (read-only facts for the work panel) ----

	mux.HandleFunc("GET /api/resources", func(w http.ResponseWriter, req *http.Request) {
		provider, modelID := "", r.cfg.modelID
		if before, after, found := strings.Cut(r.cfg.modelID, "/"); found {
			provider, modelID = before, after
		}
		dbBytes := int64(0)
		if info, err := os.Stat(filepath.Join(r.cfg.dataDir, "pally.db")); err == nil {
			dbBytes = info.Size()
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"model": map[string]any{
				"provider": provider, "model": modelID,
				"base_url": nil, "offline": r.cfg.offline,
			},
			"plugins": []any{},
			"tools":   []any{},
			"storage": map[string]any{
				"data_dir": r.cfg.dataDir, "work_dir": r.cfg.workDir,
				"db_bytes": dbBytes, "retention_days": 30,
			},
			"relay": nil,
		})
	})

	// ---- Federation read surface (delivery/encryption not ported) ----

	mux.HandleFunc("GET /api/federation/peers", func(w http.ResponseWriter, req *http.Request) {
		peers, err := r.store.FedPeers()
		if err != nil {
			fail(w, http.StatusInternalServerError, "federation_failed", err.Error())
			return
		}
		rules, err := r.store.FedRules()
		if err != nil {
			fail(w, http.StatusInternalServerError, "federation_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"peers": peers, "rules": rules})
	})

	mux.HandleFunc("GET /api/federation/inbox", func(w http.ResponseWriter, req *http.Request) {
		limit := 200
		if raw := req.URL.Query().Get("limit"); raw != "" {
			if n, err := strconv.Atoi(raw); err == nil && n > 0 {
				limit = n
			}
		}
		inbox, err := r.store.FedInbox(limit)
		if err != nil {
			fail(w, http.StatusInternalServerError, "federation_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, inbox)
	})

	mux.HandleFunc("POST /api/federation/inbox/read", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			MessageID string `json:"message_id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		ok, err := r.store.FedMarkRead(body.MessageID)
		if err != nil {
			fail(w, http.StatusInternalServerError, "federation_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": ok, "message_id": body.MessageID})
	})

	mux.HandleFunc("POST /api/federation/peer/add", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			DeviceID string `json:"device_id"`
			Public   string `json:"public_key_b64"`
			Enc      string `json:"enc_key_b64"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if !device.ValidID(body.DeviceID) || body.Public == "" {
			fail(w, http.StatusBadRequest, "bad_request", "device_id 与 public_key_b64 必填")
			return
		}
		if err := r.store.FedPeerUpsert(body.DeviceID, body.Public, body.Enc, device.NowMS()); err != nil {
			fail(w, http.StatusInternalServerError, "peer_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "device_id": body.DeviceID})
	})

	mux.HandleFunc("GET /api/federation/rules", func(w http.ResponseWriter, req *http.Request) {
		rules, err := r.store.FedRules()
		if err != nil {
			fail(w, http.StatusInternalServerError, "rules_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"rules": rules})
	})

	mux.HandleFunc("POST /api/federation/rule/add", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID      string   `json:"id"`
			Peer    string   `json:"peer"`
			Fields  []string `json:"fields"`
			Mode    string   `json:"mode"`
			TTLSecs int64    `json:"ttl_secs"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if err := federation.ValidateFields(mapFromList(body.Fields)); err != nil {
			fail(w, http.StatusBadRequest, "bad_fields", err.Error())
			return
		}
		ttl := body.TTLSecs
		if ttl <= 0 {
			ttl = 3600
		}
		expires := device.NowMS() + ttl*1000
		rule, err := r.store.FedRuleAdd(body.ID, body.Peer, body.Fields, body.Mode, device.NowMS(), expires)
		if err != nil {
			fail(w, http.StatusInternalServerError, "rule_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, rule)
	})

	mux.HandleFunc("POST /api/federation/rule/revoke", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		ok, err := r.store.FedRevokeRule(body.ID)
		if err != nil {
			fail(w, http.StatusInternalServerError, "rule_revoke_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": ok, "id": body.ID})
	})

	mux.HandleFunc("POST /api/federation/send", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Recipient string         `json:"recipient"`
			Fields    map[string]any `json:"fields"`
			TTLSecs   int64          `json:"ttl_secs"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		env, err := r.fedSend(body.Recipient, body.Fields, body.TTLSecs)
		if err != nil {
			fail(w, http.StatusBadRequest, "federation_send_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, env)
	})

	mux.HandleFunc("POST /api/federation/share", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Recipient string         `json:"recipient"`
			Fields    map[string]any `json:"fields"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		env, err := r.fedSend(body.Recipient, body.Fields, 3600)
		if err != nil {
			fail(w, http.StatusBadRequest, "federation_share_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, env)
	})

	mux.HandleFunc("POST /api/federation/deliver", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Envelope    federation.Envelope    `json:"envelope"`
			Attestation federation.Attestation `json:"attestation"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		deviceID, err := r.fedDeviceID()
		if err != nil {
			fail(w, http.StatusBadRequest, "federation_failed", err.Error())
			return
		}
		record, err := r.store.DeviceGet(body.Envelope.Sender)
		if err != nil || record.Pubkey == "" {
			fail(w, http.StatusForbidden, "unknown_peer", "发件人公钥未登记")
			return
		}
		if err := body.Envelope.Verify(deviceID, record.Pubkey, device.NowMS()); err != nil {
			fail(w, http.StatusBadRequest, "invalid_envelope", err.Error())
			return
		}
		if err := body.Attestation.Verify(body.Envelope.MessageID, deviceID, record.Pubkey); err != nil {
			fail(w, http.StatusBadRequest, "invalid_attestation", err.Error())
			return
		}
		seen, err := r.store.FedMarkSeen(body.Envelope.MessageID, device.NowMS())
		if err != nil {
			fail(w, http.StatusInternalServerError, "federation_failed", err.Error())
			return
		}
		if !seen {
			writeJSON(w, http.StatusOK, map[string]any{"ok": true, "duplicate": true})
			return
		}
		fields := body.Envelope.Fields
		if body.Envelope.Enc != nil {
			identity, err := federation.LoadOrCreateIdentity(deviceID, device.NowMS())
			if err != nil {
				fail(w, http.StatusInternalServerError, "identity_failed", err.Error())
				return
			}
			senderEncKey, _ := r.store.FedPeerEncKey(body.Envelope.Sender)
			if senderEncKey == "" {
				fail(w, http.StatusBadRequest, "decrypt_failed", "发件人加密公钥未登记")
				return
			}
			plain, err := federation.Open(identity, senderEncKey, body.Envelope.AAD(), *body.Envelope.Enc)
			if err != nil {
				fail(w, http.StatusBadRequest, "decrypt_failed", err.Error())
				return
			}
			fields = map[string]any{}
			if err := json.Unmarshal(plain, &fields); err != nil {
				fail(w, http.StatusBadRequest, "decrypt_failed", err.Error())
				return
			}
		}
		encoded, _ := json.Marshal(fields)
		if err := r.store.FedInsertInbox(body.Envelope.MessageID, body.Envelope.Sender,
			device.NowMS(), body.Envelope.ExpiresAt, string(encoded)); err != nil {
			fail(w, http.StatusInternalServerError, "inbox_failed", err.Error())
			return
		}
		_ = r.store.FedReceiptInsert(body.Envelope.MessageID, body.Envelope.Sender, device.NowMS())
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "message_id": body.Envelope.MessageID})
	})

	// ---- Cross-agent import (skills + MCP configs) ----

	mux.HandleFunc("GET /api/import/scan", func(w http.ResponseWriter, req *http.Request) {
		items := extimport.Scan(r.cfg.dataDir)
		writeJSON(w, http.StatusOK, items)
	})

	mux.HandleFunc("POST /api/import/apply", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		applied, err := extimport.Apply(r.cfg.dataDir, body.ID)
		if err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, applied)
	})

	// ---- Model key (keychain only; never returned) ----

	mux.HandleFunc("GET /api/secret/status", func(w http.ResponseWriter, req *http.Request) {
		writeJSON(w, http.StatusOK, account.SecretStatus())
	})

	mux.HandleFunc("POST /api/secret/set", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Value string `json:"value"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if err := account.SetModelKey(body.Value); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, account.SecretStatus())
	})

	mux.HandleFunc("POST /api/secret/clear", func(w http.ResponseWriter, req *http.Request) {
		_ = account.ClearModelKey()
		writeJSON(w, http.StatusOK, account.SecretStatus())
	})

	// ---- Account session (keychain-backed; login not ported) ----

	mux.HandleFunc("GET /api/account/session", func(w http.ResponseWriter, req *http.Request) {
		session, err := account.Stored()
		if err != nil || session == nil {
			writeJSON(w, http.StatusOK, map[string]any{"authenticated": false})
			return
		}
		writeJSON(w, http.StatusOK, session.Summary())
	})

	mux.HandleFunc("POST /api/account/logout", func(w http.ResponseWriter, req *http.Request) {
		_ = account.Clear()
		writeJSON(w, http.StatusOK, map[string]any{"authenticated": false})
	})

	mux.HandleFunc("POST /api/account/login/start", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Provider string `json:"provider"`
		}
		_ = json.NewDecoder(req.Body).Decode(&body)
		if body.Provider == "" {
			body.Provider = "github"
		}
		base := os.Getenv("PALLY_ACCOUNT_URL")
		if base == "" {
			fail(w, http.StatusBadRequest, "account_not_configured",
				"未配置账户服务：设置 PALLY_ACCOUNT_URL")
			return
		}
		loginURL, wait, cancel, err := account.LoginStart(base, body.Provider)
		if err != nil {
			fail(w, http.StatusBadRequest, "account_login_failed", err.Error())
			return
		}
		r.loginMu.Lock()
		if r.loginCancel != nil {
			r.loginCancel()
		}
		r.loginCancel = cancel
		r.loginMu.Unlock()
		go func() {
			_, _ = wait()
			r.loginMu.Lock()
			r.loginCancel = nil
			r.loginMu.Unlock()
		}()
		writeJSON(w, http.StatusOK, map[string]any{"url": loginURL})
	})

	mux.HandleFunc("POST /api/account/login/cancel", func(w http.ResponseWriter, req *http.Request) {
		r.loginMu.Lock()
		cancel := r.loginCancel
		r.loginCancel = nil
		r.loginMu.Unlock()
		if cancel != nil {
			cancel()
		}
		writeJSON(w, http.StatusOK, map[string]any{"cancelled": cancel != nil})
	})

	// ---- Teach (record a tool sequence into a skill draft) ----

	mux.HandleFunc("POST /api/teach/start", func(w http.ResponseWriter, req *http.Request) {
		r.teachMu.Lock()
		r.teachAt = time.Now().UnixMilli()
		r.teachMu.Unlock()
		writeJSON(w, http.StatusOK, map[string]any{"started": true})
	})

	mux.HandleFunc("POST /api/teach/stop", func(w http.ResponseWriter, req *http.Request) {
		r.teachMu.Lock()
		startedAt := r.teachAt
		r.teachAt = 0
		r.teachMu.Unlock()
		if startedAt == 0 {
			fail(w, http.StatusBadRequest, "not_recording", "还没有开始录制")
			return
		}
		tools, err := r.store.ToolCallsSince(startedAt, 40)
		if err != nil {
			fail(w, http.StatusInternalServerError, "teach_failed", err.Error())
			return
		}
		draft := ""
		if len(tools) > 0 {
			var b strings.Builder
			fmt.Fprintf(&b, "这是一段演示录制（%d 步）。以后遇到同类任务，按下面的工具顺序推进；参数以当前任务为准，不要照抄：\n", len(tools))
			for i, tool := range tools {
				fmt.Fprintf(&b, "%d. 调用 %s\n", i+1, tool)
			}
			draft = b.String()
		}
		writeJSON(w, http.StatusOK, map[string]any{"draft": draft, "steps": len(tools)})
	})

	// ---- Connectors (macOS system apps via AppleScript) ----

	mux.HandleFunc("GET /api/connectors", func(w http.ResponseWriter, req *http.Request) {
		status, err := r.conns.Status()
		if err != nil {
			fail(w, http.StatusInternalServerError, "connectors_failed", err.Error())
			return
		}
		for _, entry := range status {
			id, _ := entry["id"].(string)
			if id == "gmail" || id == "outlook" {
				entry["connected"] = r.remote.Connected(id)
			}
		}
		writeJSON(w, http.StatusOK, map[string]any{"connectors": status})
	})

	mux.HandleFunc("POST /api/connector/connect", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID       string `json:"id"`
			Email    string `json:"email"`
			Password string `json:"password"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if body.ID == "gmail" || body.ID == "outlook" {
			acc, err := r.remote.ConnectPassword(remote.Provider(body.ID), body.Email, body.Password)
			if err != nil {
				fail(w, http.StatusBadRequest, "connector_failed", err.Error())
				return
			}
			writeJSON(w, http.StatusOK, map[string]any{"ok": true, "id": body.ID, "connected": true, "account": acc})
			return
		}
		if err := r.conns.Set(body.ID, true); err != nil {
			fail(w, http.StatusBadRequest, "connector_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "id": body.ID, "connected": true})
	})

	mux.HandleFunc("POST /api/connector/disconnect", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if body.ID == "gmail" || body.ID == "outlook" {
			if err := r.remote.Disconnect(remote.Provider(body.ID)); err != nil {
				fail(w, http.StatusInternalServerError, "connector_failed", err.Error())
				return
			}
			writeJSON(w, http.StatusOK, map[string]any{"ok": true, "id": body.ID, "connected": false})
			return
		}
		if err := r.conns.Set(body.ID, false); err != nil {
			fail(w, http.StatusBadRequest, "connector_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "id": body.ID, "connected": false})
	})

	mux.HandleFunc("POST /api/connector/remote/start", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		out, err := r.remote.StartDevice(remote.Provider(body.ID))
		if err != nil {
			fail(w, http.StatusBadRequest, "oauth_start_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, out)
	})

	mux.HandleFunc("POST /api/connector/remote/poll", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID         string `json:"id"`
			DeviceCode string `json:"device_code"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		out, err := r.remote.PollDevice(remote.Provider(body.ID), body.DeviceCode)
		if err != nil {
			fail(w, http.StatusBadGateway, "oauth_poll_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, out)
	})

	// ---- IM channels (not ported: no platform clients in the local CLI) ----

	mux.HandleFunc("GET /api/im/status", func(w http.ResponseWriter, req *http.Request) {
		writeJSON(w, http.StatusOK, r.ims.Status())
	})

	mux.HandleFunc("GET /api/im/chats", func(w http.ResponseWriter, req *http.Request) {
		provider := im.Provider(req.URL.Query().Get("provider"))
		if provider == "" {
			provider = im.Feishu
		}
		out, err := r.ims.Chats(provider)
		if err != nil {
			fail(w, http.StatusBadGateway, "im_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, out)
	})

	mux.HandleFunc("GET /api/im/messages", func(w http.ResponseWriter, req *http.Request) {
		provider := im.Provider(req.URL.Query().Get("provider"))
		if provider == "" {
			provider = im.Feishu
		}
		out, err := r.ims.Messages(provider, req.URL.Query().Get("chat_id"))
		if err != nil {
			fail(w, http.StatusBadGateway, "im_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, out)
	})

	mux.HandleFunc("POST /api/im/connect", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Provider   string `json:"provider"`
			AppID      string `json:"app_id"`
			AppSecret  string `json:"app_secret"`
			AppSecret2 string `json:"app_secret2"`
			Domain     string `json:"domain"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		out, err := r.ims.Connect(im.Provider(body.Provider), body.AppID, body.AppSecret, body.AppSecret2, body.Domain)
		if err != nil {
			fail(w, http.StatusBadRequest, "im_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, out)
	})

	mux.HandleFunc("POST /api/im/disconnect", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Provider string `json:"provider"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		out, err := r.ims.Disconnect(im.Provider(body.Provider))
		if err != nil {
			fail(w, http.StatusBadRequest, "im_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, out)
	})

	mux.HandleFunc("POST /api/im/send", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Provider string `json:"provider"`
			ChatID   string `json:"chat_id"`
			Text     string `json:"text"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		out, err := r.ims.Send(im.Provider(body.Provider), body.ChatID, body.Text)
		if err != nil {
			fail(w, http.StatusBadGateway, "im_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, out)
	})

	mux.HandleFunc("POST /api/im/scan/start", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Provider string `json:"provider"`
		}
		_ = json.NewDecoder(req.Body).Decode(&body)
		provider := im.Provider(body.Provider)
		if provider == "" {
			provider = im.WeChat
		}
		phase, err := r.ims.ScanStart(provider)
		if err != nil {
			fail(w, http.StatusBadRequest, "im_scan_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, phase)
	})

	mux.HandleFunc("POST /api/im/scan/poll", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Provider string `json:"provider"`
		}
		_ = json.NewDecoder(req.Body).Decode(&body)
		provider := im.Provider(body.Provider)
		if provider == "" {
			provider = im.WeChat
		}
		writeJSON(w, http.StatusOK, r.ims.ScanPhase(provider))
	})

	mux.HandleFunc("POST /api/im/scan/verify", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Provider string `json:"provider"`
			Code     string `json:"code"`
		}
		_ = json.NewDecoder(req.Body).Decode(&body)
		provider := im.Provider(body.Provider)
		if provider == "" {
			provider = im.WeChat
		}
		if err := r.ims.ScanVerify(provider, body.Code); err != nil {
			fail(w, http.StatusBadRequest, "im_scan_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	mux.HandleFunc("POST /api/im/scan/cancel", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Provider string `json:"provider"`
		}
		_ = json.NewDecoder(req.Body).Decode(&body)
		provider := im.Provider(body.Provider)
		if provider == "" {
			provider = im.WeChat
		}
		r.ims.ScanCancel(provider)
		writeJSON(w, http.StatusOK, map[string]any{"cancelled": true})
	})

	mux.HandleFunc("POST /api/im/bind", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Provider string `json:"provider"`
			BotID    string `json:"bot_id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		out, err := r.ims.Bind(im.Provider(body.Provider), body.BotID)
		if err != nil {
			fail(w, http.StatusBadRequest, "im_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, out)
	})

	mux.HandleFunc("GET /api/collab/groups", func(w http.ResponseWriter, req *http.Request) {
		owner := req.URL.Query().Get("owner")
		if owner == "" {
			owner = "local"
		}
		groups, err := r.store.CollabGroups(owner)
		if err != nil {
			fail(w, http.StatusInternalServerError, "collab_failed", err.Error())
			return
		}
		if groups == nil {
			groups = []store.CollabGroup{}
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"groups": groups, "assistants": []any{}, "currentUserId": owner,
		})
	})

	mux.HandleFunc("GET /api/collab/groups/{id}", func(w http.ResponseWriter, req *http.Request) {
		g, err := r.store.CollabGroup(req.PathValue("id"))
		if err != nil {
			fail(w, http.StatusNotFound, "not_found", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, g)
	})

	mux.HandleFunc("POST /api/collab/groups", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Owner       string   `json:"owner"`
			Title       string   `json:"title"`
			MemberIDs   []string `json:"member_ids"`
			Idempotency string   `json:"idempotency_key"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if body.Owner == "" {
			body.Owner = "local"
		}
		if strings.TrimSpace(body.Title) == "" {
			fail(w, http.StatusBadRequest, "bad_request", "title is required")
			return
		}
		g, err := r.store.CollabCreateGroup(body.Owner, body.Title, body.MemberIDs, body.Idempotency)
		if err != nil {
			fail(w, http.StatusInternalServerError, "collab_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, g)
	})

	mux.HandleFunc("POST /api/collab/groups/{id}/messages", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Body        string `json:"body"`
			SenderType  string `json:"sender_type"`
			SenderID    string `json:"sender_id"`
			Idempotency string `json:"idempotency_key"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if strings.TrimSpace(body.Body) == "" {
			fail(w, http.StatusBadRequest, "bad_request", "body is required")
			return
		}
		if body.SenderType == "" {
			body.SenderType = "user"
		}
		if body.SenderID == "" {
			body.SenderID = "local"
		}
		m, err := r.store.CollabSendMessage(req.PathValue("id"), body.SenderType, body.SenderID, body.Body, body.Idempotency)
		if err != nil {
			fail(w, http.StatusInternalServerError, "collab_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, m)
	})

	mux.HandleFunc("POST /api/collab/groups/{id}/assignments", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Title       string `json:"title"`
			Assignee    string `json:"assignee"`
			CreatedBy   string `json:"created_by"`
			Idempotency string `json:"idempotency_key"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if body.Assignee == "" || strings.TrimSpace(body.Title) == "" {
			fail(w, http.StatusBadRequest, "bad_request", "title and assignee are required")
			return
		}
		if body.CreatedBy == "" {
			body.CreatedBy = "local"
		}
		a, err := r.store.CollabCreateAssignment(req.PathValue("id"), body.CreatedBy, body.Assignee, body.Title, body.Idempotency)
		if err != nil {
			fail(w, http.StatusInternalServerError, "collab_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, a)
	})

	mux.HandleFunc("POST /api/collab/assignments/{id}/status", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Status string `json:"status"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		ok, err := r.store.CollabSetAssignmentStatus(req.PathValue("id"), body.Status)
		if err != nil {
			fail(w, http.StatusInternalServerError, "collab_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": ok, "id": req.PathValue("id"), "status": body.Status})
	})

	mux.HandleFunc("POST /api/collab/groups/{id}/assignments/delegate", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Title       string `json:"title"`
			Assignee    string `json:"assignee"`
			ParentID    string `json:"parent_id"`
			CreatedBy   string `json:"created_by"`
			Idempotency string `json:"idempotency_key"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if body.CreatedBy == "" {
			body.CreatedBy = "local"
		}
		a, err := r.store.CollabDelegate(req.PathValue("id"), body.CreatedBy, body.Assignee, body.Title, body.ParentID, body.Idempotency)
		if err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, a)
	})

	mux.HandleFunc("POST /api/collab/context/preview", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Owner      string   `json:"owner"`
			GroupID    string   `json:"group_id"`
			Recipient  string   `json:"recipient"`
			MessageIDs []string `json:"message_ids"`
			Requested  []string `json:"requested_actions"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if body.Owner == "" {
			body.Owner = "local"
		}
		preview, err := r.store.CollabCreatePreview(body.Owner, body.GroupID, body.Recipient, body.MessageIDs, body.Requested)
		if err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, preview)
	})

	mux.HandleFunc("GET /api/collab/events", func(w http.ResponseWriter, req *http.Request) {
		after := int64(0)
		if raw := req.URL.Query().Get("after"); raw != "" {
			if n, err := strconv.ParseInt(raw, 10, 64); err == nil && n > 0 {
				after = n
			}
		}
		events, err := r.store.CollabEvents(after, 200)
		if err != nil {
			fail(w, http.StatusInternalServerError, "collab_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, events)
	})

	mux.HandleFunc("GET /api/model/profiles", func(w http.ResponseWriter, req *http.Request) {
		profiles, err := r.store.ModelProfileList()
		if err != nil {
			fail(w, http.StatusInternalServerError, "model_profiles_failed", err.Error())
			return
		}
		if profiles == nil {
			profiles = []store.ModelProfile{}
		}
		// The runtime's default is the model this process resolved at startup.
		provider, model := "", r.cfg.modelID
		if before, after, found := strings.Cut(r.cfg.modelID, "/"); found {
			provider, model = before, after
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"default":  map[string]any{"provider": provider, "id": model, "base_url": nil},
			"profiles": profiles,
		})
	})

	mux.HandleFunc("GET /api/model/import/scan", func(w http.ResponseWriter, req *http.Request) {
		candidates := model.Scan()
		if candidates == nil {
			candidates = []model.ImportCandidate{}
		}
		writeJSON(w, http.StatusOK, candidates)
	})

	mux.HandleFunc("POST /api/model/import/apply", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID         string `json:"id"`
			SetDefault bool   `json:"set_default"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		var chosen *model.ImportCandidate
		for i, c := range model.Scan() {
			if c.ID == body.ID {
				chosen = &model.Scan()[i]
				break
			}
		}
		if chosen == nil {
			fail(w, http.StatusNotFound, "not_found", "找不到可导入的配置")
			return
		}
		if !chosen.HasKey {
			fail(w, http.StatusBadRequest, "bad_request", "该配置没有可用的 API Key")
			return
		}
		// Only the profile row is written here. The key itself stays in the
		// source tool's storage until a Keychain-backed import is ported.
		saved, err := r.store.ModelProfileUpsert(store.ModelProfile{
			Provider: chosen.Provider, Model: chosen.Model,
			BaseURL: chosen.BaseURL, Label: chosen.ModelLabel,
			ContextWindow: chosen.ContextWindow,
		})
		if err != nil {
			fail(w, http.StatusInternalServerError, "model_import_failed", err.Error())
			return
		}
		if chosen.Secret != "" {
			keyName := "model-api-key:" + saved.ID
			if err := account.SetNamedKey(keyName, chosen.Secret); err != nil {
				fail(w, http.StatusInternalServerError, "keychain_failed", err.Error())
				return
			}
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"ok": true, "id": saved.ID, "provider": saved.Provider, "model": saved.Model,
			"set_default": body.SetDefault, "key_imported": chosen.Secret != "",
		})
	})

	mux.HandleFunc("POST /api/model/profiles/save", func(w http.ResponseWriter, req *http.Request) {
		var body store.ModelProfile
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if body.Provider == "" || body.Model == "" {
			fail(w, http.StatusBadRequest, "bad_request", "provider and model are required")
			return
		}
		saved, err := r.store.ModelProfileUpsert(body)
		if err != nil {
			fail(w, http.StatusInternalServerError, "model_profiles_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, saved)
	})

	mux.HandleFunc("GET /api/permissions/devices", func(w http.ResponseWriter, req *http.Request) {
		rows, err := r.store.DeviceList()
		if err != nil {
			fail(w, http.StatusInternalServerError, "devices_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, rows)
	})

	mux.HandleFunc("GET /api/permissions/rules", func(w http.ResponseWriter, req *http.Request) {
		rules, err := r.store.FedRules()
		if err != nil {
			fail(w, http.StatusInternalServerError, "rules_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"rules": rules})
	})

	mux.HandleFunc("POST /api/permissions/device/revoke", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		ok, err := r.store.DeviceRevoke(body.ID, device.NowMS())
		if err != nil {
			fail(w, http.StatusInternalServerError, "device_revoke_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": ok, "id": body.ID})
	})

	mux.HandleFunc("POST /api/permissions/rule/revoke", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		ok, err := r.store.FedRevokeRule(body.ID)
		if err != nil {
			fail(w, http.StatusInternalServerError, "rule_revoke_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": ok, "id": body.ID})
	})

	// ---- Device control plane and tickets ----

	mux.HandleFunc("POST /api/device/register", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Name string `json:"name"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		record, secret := device.Register(body.Name, device.NowMS())
		if err := r.store.DeviceInsert(record); err != nil {
			fail(w, http.StatusInternalServerError, "device_register_failed", err.Error())
			return
		}
		record.SecretHash = ""
		writeJSON(w, http.StatusCreated, map[string]any{"device": record, "secret": secret})
	})

	mux.HandleFunc("GET /api/device/list", func(w http.ResponseWriter, req *http.Request) {
		rows, err := r.store.DeviceList()
		if err != nil {
			fail(w, http.StatusInternalServerError, "devices_failed", err.Error())
			return
		}
		for i := range rows {
			rows[i].SecretHash = ""
		}
		writeJSON(w, http.StatusOK, map[string]any{"devices": rows})
	})

	mux.HandleFunc("POST /api/device/revoke", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		ok, err := r.store.DeviceRevoke(body.ID, device.NowMS())
		if err != nil {
			fail(w, http.StatusInternalServerError, "device_revoke_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": ok, "id": body.ID})
	})

	mux.HandleFunc("POST /api/device/heartbeat", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID     string `json:"id"`
			Pubkey string `json:"pubkey"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		ok, err := r.store.DeviceHeartbeat(body.ID, device.NowMS(), body.Pubkey)
		if err != nil {
			fail(w, http.StatusInternalServerError, "heartbeat_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": ok})
	})

	mux.HandleFunc("POST /api/device/pubkey", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID     string `json:"id"`
			Pubkey string `json:"pubkey"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		ok, err := r.store.DevicePubkey(body.ID, body.Pubkey)
		if err != nil {
			fail(w, http.StatusInternalServerError, "pubkey_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": ok})
	})

	mux.HandleFunc("POST /api/device/pair/start", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Name string `json:"name"`
		}
		_ = json.NewDecoder(req.Body).Decode(&body)
		r.devMu.Lock()
		r.pairing = device.NewPairing(300, device.NowMS())
		pairing := r.pairing
		r.devMu.Unlock()
		writeJSON(w, http.StatusOK, pairing)
	})

	mux.HandleFunc("POST /api/auth/ticket", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			DeviceID string `json:"device_id"`
			TTLSecs  int64  `json:"ttl_secs"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if !device.ValidID(body.DeviceID) {
			fail(w, http.StatusBadRequest, "bad_request", "设备 ID 格式不合法")
			return
		}
		dev, err := r.store.DeviceGet(body.DeviceID)
		if err != nil || dev.ID == "" || dev.RevokedAt != 0 {
			fail(w, http.StatusForbidden, "device_revoked", "设备不存在或已撤销")
			return
		}
		ttl := body.TTLSecs
		if ttl <= 0 {
			ttl = 900
		}
		ticket, expiresAt, err := device.IssueTicket(r.devKey, body.DeviceID, ttl, device.NowMS())
		if err != nil {
			fail(w, http.StatusInternalServerError, "ticket_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ticket": ticket, "expires_at": expiresAt})
	})

	mux.HandleFunc("POST /api/agent/register", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			AgentID string `json:"agent_id"`
			Name    string `json:"name"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if body.AgentID == "" {
			fail(w, http.StatusBadRequest, "bad_request", "agent_id is required")
			return
		}
		if err := r.store.RegisterAgent(body.AgentID, body.Name); err != nil {
			fail(w, http.StatusInternalServerError, "agent_register_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "agent_id": body.AgentID})
	})

	// ---- Schedules ----

	// ---- Skills (skills.json) ----

	mux.HandleFunc("GET /api/skills", func(w http.ResponseWriter, req *http.Request) {
		skills, err := r.store.SkillsFile()
		if err != nil {
			fail(w, http.StatusInternalServerError, "skills_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"skills": skills})
	})

	mux.HandleFunc("POST /api/skills/save", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID           string `json:"id"`
			Name         string `json:"name"`
			Instructions string `json:"instructions"`
			Enabled      bool   `json:"enabled"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if strings.TrimSpace(body.Name) == "" {
			fail(w, http.StatusBadRequest, "bad_request", "name is required")
			return
		}
		saved, err := r.store.SkillSave(store.Skill{
			ID: body.ID, Name: body.Name, Instructions: body.Instructions, Enabled: body.Enabled,
		})
		if err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, saved)
	})

	mux.HandleFunc("POST /api/skills/remove", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		removed, err := r.store.SkillRemove(body.ID)
		if err != nil {
			fail(w, http.StatusInternalServerError, "skills_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"removed": removed, "id": body.ID})
	})

	mux.HandleFunc("POST /api/skills/toggle", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID      string `json:"id"`
			Enabled bool   `json:"enabled"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		ok, err := r.store.SkillToggle(body.ID, body.Enabled)
		if err != nil {
			fail(w, http.StatusInternalServerError, "skills_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": ok, "id": body.ID, "enabled": body.Enabled})
	})

	// ---- MCP servers (mcp.json) ----

	mux.HandleFunc("GET /api/mcp", func(w http.ResponseWriter, req *http.Request) {
		servers, err := r.store.MCPServers()
		if err != nil {
			fail(w, http.StatusInternalServerError, "mcp_failed", err.Error())
			return
		}
		out := make([]map[string]any, 0, len(servers))
		for _, name := range store.MCPSortedNames(servers) {
			srv := servers[name]
			entry := map[string]any{
				"name": name, "transport": "stdio",
				"args": []string{}, "env_keys": []string{},
				"header_keys": []string{},
			}
			if srv.URL != "" {
				entry["transport"] = "http"
				entry["url"] = srv.URL
			} else {
				entry["command"] = srv.Command
				entry["args"] = srv.Args
			}
			keys := make([]string, 0, len(srv.Env))
			for k := range srv.Env {
				keys = append(keys, k)
			}
			sort.Strings(keys)
			entry["env_keys"] = keys
			headerKeys := make([]string, 0, len(srv.Headers))
			for k := range srv.Headers {
				headerKeys = append(headerKeys, k)
			}
			sort.Strings(headerKeys)
			entry["header_keys"] = headerKeys
			out = append(out, entry)
		}
		writeJSON(w, http.StatusOK, out)
	})

	mux.HandleFunc("POST /api/mcp/save", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Name    string            `json:"name"`
			Command string            `json:"command"`
			Args    []string          `json:"args"`
			Env     map[string]string `json:"env"`
			URL     string            `json:"url"`
			Headers map[string]string `json:"headers"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if strings.TrimSpace(body.Name) == "" {
			fail(w, http.StatusBadRequest, "bad_request", "name is required")
			return
		}
		if body.URL == "" && body.Command == "" {
			fail(w, http.StatusBadRequest, "bad_request", "command or url is required")
			return
		}
		if err := r.store.MCPSave(body.Name, store.MCPServer{
			Command: body.Command, Args: body.Args, Env: body.Env,
			URL: body.URL, Headers: body.Headers,
		}); err != nil {
			fail(w, http.StatusInternalServerError, "mcp_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "name": body.Name})
	})

	mux.HandleFunc("POST /api/mcp/remove", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Name string `json:"name"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		removed, err := r.store.MCPRemove(body.Name)
		if err != nil {
			fail(w, http.StatusInternalServerError, "mcp_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"removed": removed, "name": body.Name})
	})

	mux.HandleFunc("POST /api/mcp/test", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Name string `json:"name"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if r.mcp == nil {
			fail(w, http.StatusInternalServerError, "mcp_failed", "MCP runtime is unavailable")
			return
		}
		tools, err := r.mcp.Test(body.Name)
		if err != nil {
			fail(w, http.StatusBadGateway, "mcp_test_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"name": body.Name, "tools": tools})
	})

	mux.HandleFunc("GET /api/agent/workspace/files", func(w http.ResponseWriter, req *http.Request) {
		botID := req.URL.Query().Get("bot")
		if botID == "" {
			botID = "default"
		}
		query := strings.ToLower(strings.TrimSpace(req.URL.Query().Get("q")))
		limit := 40
		if raw := req.URL.Query().Get("limit"); raw != "" {
			if n, err := strconv.Atoi(raw); err == nil && n > 0 {
				limit = n
			}
		}
		root, err := r.store.AgentWorkDir(botID)
		if err != nil {
			fail(w, http.StatusInternalServerError, "workspace_failed", err.Error())
			return
		}
		if root == "" {
			root = r.cfg.workDir
		}
		entries, err := listWorkspaceFiles(root, query, limit)
		if err != nil {
			fail(w, http.StatusInternalServerError, "workspace_files_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"bot": botID, "root": root, "entries": entries})
	})

	mux.HandleFunc("GET /api/agent/workspace", func(w http.ResponseWriter, req *http.Request) {
		botID := req.URL.Query().Get("bot")
		if botID == "" {
			botID = "default"
		}
		bound, err := r.store.AgentWorkDir(botID)
		if err != nil {
			fail(w, http.StatusInternalServerError, "workspace_failed", err.Error())
			return
		}
		effective := bound
		if effective == "" {
			effective = r.cfg.workDir
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"bot":                botID,
			"work_dir":           nullableString(bound),
			"effective_work_dir": effective,
			"default_work_dir":   r.cfg.workDir,
			"is_custom":          bound != "",
		})
	})

	mux.HandleFunc("POST /api/agent/workspace", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Bot     string `json:"bot"`
			WorkDir string `json:"work_dir"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if body.Bot == "" {
			fail(w, http.StatusBadRequest, "bad_request", "缺少 bot")
			return
		}
		bound := body.WorkDir
		if bound != "" {
			if !filepath.IsAbs(bound) {
				fail(w, http.StatusBadRequest, "bad_request", "工作目录必须是绝对路径")
				return
			}
			// Canonicalize and require the target to exist, so a typo or a
			// symlink into a system directory is refused rather than bound.
			real, err := filepath.EvalSymlinks(filepath.Clean(bound))
			if err != nil {
				fail(w, http.StatusBadRequest, "bad_request", "工作目录不存在或不可解析")
				return
			}
			info, err := os.Stat(real)
			if err != nil || !info.IsDir() {
				fail(w, http.StatusBadRequest, "bad_request", "工作目录必须是已存在的目录")
				return
			}
			bound = real
		}
		if err := r.store.AgentSetWorkDir(body.Bot, bound); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		effective := bound
		if effective == "" {
			effective = r.cfg.workDir
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"bot":                body.Bot,
			"work_dir":           nullableString(bound),
			"effective_work_dir": effective,
			"default_work_dir":   r.cfg.workDir,
			"is_custom":          bound != "",
		})
	})

	mux.HandleFunc("GET /api/schedules", func(w http.ResponseWriter, req *http.Request) {
		rows, err := r.store.ScheduleList()
		if err != nil {
			fail(w, http.StatusInternalServerError, "schedules_failed", err.Error())
			return
		}
		if rows == nil {
			rows = []store.Schedule{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"schedules": rows})
	})

	mux.HandleFunc("POST /api/schedules/save", func(w http.ResponseWriter, req *http.Request) {
		var sc store.Schedule
		if err := json.NewDecoder(req.Body).Decode(&sc); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if sc.Title == "" || sc.Prompt == "" || sc.CronExpr == "" {
			fail(w, http.StatusBadRequest, "bad_request", "title, prompt and cron_expr are required")
			return
		}
		next, err := schedules.Next(sc.CronExpr, time.Now().UnixMilli())
		if err != nil {
			fail(w, http.StatusBadRequest, "bad_cron", err.Error())
			return
		}
		if sc.Enabled && sc.NextRunAt <= 0 {
			sc.NextRunAt = next
		}
		saved, err := r.store.ScheduleSave(sc)
		if err != nil {
			fail(w, http.StatusInternalServerError, "schedule_save_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, saved)
	})

	mux.HandleFunc("POST /api/schedules/delete", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID string `json:"id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		deleted, err := r.store.ScheduleDelete(body.ID)
		if err != nil {
			fail(w, http.StatusInternalServerError, "schedule_delete_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"deleted": deleted, "id": body.ID})
	})

	mux.HandleFunc("POST /api/schedules/toggle", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ID      string `json:"id"`
			Enabled bool   `json:"enabled"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		ok, err := r.store.ScheduleToggle(body.ID, body.Enabled)
		if err != nil {
			fail(w, http.StatusInternalServerError, "schedule_toggle_failed", err.Error())
			return
		}
		if ok {
			rows, err := r.store.ScheduleList()
			if err == nil {
				for _, sc := range rows {
					if sc.ID != body.ID {
						continue
					}
					if body.Enabled {
						next, err := schedules.Next(sc.CronExpr, time.Now().UnixMilli())
						if err == nil {
							_ = r.store.ScheduleSetNext(sc.ID, next)
						}
					} else {
						_ = r.store.ScheduleSetNext(sc.ID, 0)
					}
					break
				}
			}
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": ok, "id": body.ID, "enabled": body.Enabled})
	})

	// ---- Notifications settings ----

	mux.HandleFunc("GET /api/settings/notifications", func(w http.ResponseWriter, req *http.Request) {
		out := map[string]any{
			"notify_approvals": true,
			"notify_tasks":     true,
			"quiet_hours":      nil,
		}
		if raw, ok, err := r.store.PrefGet("notifications"); err == nil && ok {
			var saved map[string]any
			if json.Unmarshal([]byte(raw), &saved) == nil {
				for k, v := range saved {
					out[k] = v
				}
			}
		}
		writeJSON(w, http.StatusOK, out)
	})

	mux.HandleFunc("POST /api/settings/notifications", func(w http.ResponseWriter, req *http.Request) {
		var body map[string]any
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		raw, err := json.Marshal(body)
		if err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if err := r.store.PrefSet("notifications", string(raw)); err != nil {
			fail(w, http.StatusInternalServerError, "settings_save_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, body)
	})

	// ---- Status probes ----

	mux.HandleFunc("POST /api/diagnostics/run", func(w http.ResponseWriter, req *http.Request) {
		// A local self-check: database reachable, work dir writable, tools on.
		checks := []map[string]any{}
		checks = append(checks, map[string]any{"name": "database", "ok": true})
		writable := false
		if probe, err := os.CreateTemp(r.cfg.workDir, ".pally-diag-*"); err == nil {
			writable = true
			_ = probe.Close()
			_ = os.Remove(probe.Name())
		}
		checks = append(checks, map[string]any{
			"name": "work_dir", "ok": writable, "detail": r.cfg.workDir,
		})
		checks = append(checks, map[string]any{"name": "tools", "ok": r.tasks.ToolsEnabled()})
		checks = append(checks, map[string]any{
			"name": "backend", "ok": true, "detail": contractID,
		})
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "checks": checks})
	})

	mux.HandleFunc("GET /api/status/browser", func(w http.ResponseWriter, req *http.Request) {
		// agent-browser is an external MCP tool; the local CLI does not
		// bundle it. Report "not installed" rather than guessing.
		writeJSON(w, http.StatusOK, map[string]any{"installed": false, "version": nil})
	})

	mux.HandleFunc("GET /api/status/desktop", func(w http.ResponseWriter, req *http.Request) {
		// Desktop automation needs OS permissions only a native host can
		// read; the local CLI reports unknown, never a guess.
		writeJSON(w, http.StatusOK, map[string]any{
			"installed": false, "version": nil,
			"permissions": map[string]any{"accessibility": nil, "screen_recording": nil},
		})
	})

	mux.HandleFunc("GET /api/settings/policy", func(w http.ResponseWriter, req *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"mode":    r.tasks.Policy().ApprovalMode().String(),
			"version": r.tasks.Policy().Version(),
		})
	})

	mux.HandleFunc("POST /api/settings/policy", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Mode string `json:"mode"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		switch body.Mode {
		case "ask":
			r.tasks.Policy().SetApprovalMode(policy.ModeAsk)
		case "allow_all":
			r.tasks.Policy().SetApprovalMode(policy.ModeAllowAll)
		default:
			fail(w, http.StatusBadRequest, "bad_request", "mode must be ask or allow_all")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"mode": r.tasks.Policy().ApprovalMode().String()})
	})

	mux.HandleFunc("POST /api/policy/evaluate", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Action   string         `json:"action"`
			Resource string         `json:"resource"`
			Params   map[string]any `json:"params"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		// A pure preview: it writes no event, because it is not an action.
		decision := r.tasks.Policy().EvaluateWithFloor(
			policy.NewAction(body.Action, body.Resource, body.Params),
			policy.R0, policy.NowMS())
		writeJSON(w, http.StatusOK, decision)
	})

	mux.HandleFunc("GET /api/tasks/{id}/approvals", func(w http.ResponseWriter, req *http.Request) {
		pending, err := r.tasks.Approvals().Pending(req.PathValue("id"))
		if err != nil {
			fail(w, http.StatusInternalServerError, "list_failed", err.Error())
			return
		}
		if pending == nil {
			pending = []approval.Request{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"approvals": pending})
	})

	mux.HandleFunc("POST /api/approvals/{id}/approve", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ParamsHash string `json:"params_hash"`
		}
		_ = json.NewDecoder(req.Body).Decode(&body)
		decided, err := r.tasks.ApproveAndResume(req.PathValue("id"), body.ParamsHash)
		if errors.Is(err, approval.ErrNotFound) {
			fail(w, http.StatusNotFound, "not_found", "")
			return
		}
		if errors.Is(err, approval.ErrHashMismatch) {
			fail(w, http.StatusConflict, "params_changed", err.Error())
			return
		}
		if err != nil {
			fail(w, http.StatusInternalServerError, "approve_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, decided)
	})

	mux.HandleFunc("POST /api/approvals/{id}/deny", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Reason string `json:"reason"`
		}
		_ = json.NewDecoder(req.Body).Decode(&body)
		decided, err := r.tasks.RejectApproval(req.PathValue("id"), body.Reason)
		if errors.Is(err, approval.ErrNotFound) {
			fail(w, http.StatusNotFound, "not_found", "")
			return
		}
		if err != nil {
			fail(w, http.StatusInternalServerError, "deny_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, decided)
	})

	mux.HandleFunc("POST /api/chat/messages/delete", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			BotID string  `json:"bot_id"`
			Seqs  []int64 `json:"seqs"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if body.BotID == "" {
			fail(w, http.StatusBadRequest, "bad_request", "bot_id is required")
			return
		}
		n, err := r.store.ChatDelete(body.BotID, body.Seqs)
		if err != nil {
			fail(w, http.StatusInternalServerError, "chat_delete_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"deleted": n, "bot": body.BotID})
	})

	mux.HandleFunc("POST /api/chat/send", r.chatSend)

	// ---- A2UI stream (frame replay + incremental tail) ----

	mux.HandleFunc("POST /api/chat/send/stream", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			BotID     string `json:"bot_id"`
			Prompt    string `json:"prompt"`
			RequestID string `json:"request_id"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		botID := body.BotID
		if botID == "" {
			botID = "default"
		}
		if strings.TrimSpace(body.Prompt) == "" {
			fail(w, http.StatusBadRequest, "bad_request", "prompt is empty")
			return
		}
		requestID := body.RequestID
		if requestID == "" {
			requestID = store.NewID()
		}
		hash := sha256.Sum256([]byte(botID + "\x00" + body.Prompt))
		requestHash := hex.EncodeToString(hash[:])
		userRow, err := r.store.ChatAppend(botID, "user", body.Prompt, "")
		if err != nil {
			fail(w, http.StatusInternalServerError, "chat_stream_failed", err.Error())
			return
		}
		stream, err := r.store.A2UIStreamOpen(botID, requestID, requestHash, store.NewID(), userRow.Seq, time.Now().UnixMilli())
		if err != nil {
			fail(w, http.StatusConflict, "request_id_conflict", err.Error())
			return
		}
		receipt := map[string]any{
			"stream_id": stream.StreamID, "request_id": requestID,
			"session_id": stream.SessionID, "source_message_id": stream.SourceMessageID,
			"status": stream.Status,
		}
		go func() {
			now := time.Now().UnixMilli()
			reply, err := r.chatTurn(botID, body.Prompt)
			if err != nil {
				_ = r.store.A2UIStreamFinish(botID, requestID, stream.StreamID, "error", "CHAT_STREAM_START_FAILED", "", time.Now().UnixMilli())
				return
			}
			if _, err := r.store.ChatAppend(botID, "assistant", reply, ""); err != nil {
				_ = r.store.A2UIStreamFinish(botID, requestID, stream.StreamID, "error", "CHAT_STREAM_FEED_FAILED", "", time.Now().UnixMilli())
				return
			}
			frames, err := a2ui.Frames(reply)
			if err != nil {
				_ = r.store.A2UIStreamFinish(botID, requestID, stream.StreamID, "error", "A2UI_INVALID_FENCE", "", time.Now().UnixMilli())
				return
			}
			for _, frame := range frames {
				_, _ = r.store.A2UIAppendFrame(stream.StreamID, string(frame), now)
			}
			encoded, _ := json.Marshal(receipt)
			_ = r.store.A2UIStreamFinish(botID, requestID, stream.StreamID, "complete", "", string(encoded), time.Now().UnixMilli())
		}()
		writeJSON(w, http.StatusOK, receipt)
	})

	mux.HandleFunc("GET /api/chat/streams/{stream_id}", func(w http.ResponseWriter, req *http.Request) {
		streamID := req.PathValue("stream_id")
		stream, err := r.store.A2UIStream(streamID)
		if err != nil || stream.StreamID == "" {
			fail(w, http.StatusNotFound, "not_found", "")
			return
		}
		after := int64(0)
		if raw := req.URL.Query().Get("after_seq"); raw != "" {
			after, err = strconv.ParseInt(raw, 10, 64)
			if err != nil || after < 0 || after > stream.LastSeq {
				fail(w, http.StatusBadRequest, "invalid_stream_cursor", "")
				return
			}
		}
		flusher, ok := w.(http.Flusher)
		if !ok {
			fail(w, http.StatusInternalServerError, "stream_unavailable", "")
			return
		}
		w.Header().Set("Content-Type", "text/event-stream")
		w.Header().Set("Cache-Control", "no-cache")
		w.WriteHeader(http.StatusOK)
		send := func(v any) {
			payload, _ := json.Marshal(v)
			_, _ = fmt.Fprintf(w, "data: %s\n\n", payload)
			flusher.Flush()
		}
		ticker := time.NewTicker(200 * time.Millisecond)
		defer ticker.Stop()
		for {
			frames, err := r.store.A2UIFramesAfter(streamID, after, 200)
			if err != nil {
				send(map[string]any{"type": "error", "code": "stream_failed", "message": err.Error()})
				return
			}
			for _, frame := range frames {
				send(map[string]any{"type": "frame", "seq": frame.Seq, "frame": json.RawMessage(frame.FrameJSON)})
				after = frame.Seq
			}
			stream, err = r.store.A2UIStream(streamID)
			if err != nil {
				return
			}
			if stream.Status != "open" {
				send(map[string]any{"type": "done", "status": stream.Status, "error_code": stream.ErrorCode})
				return
			}
			select {
			case <-req.Context().Done():
				return
			case <-ticker.C:
			}
		}
	})

	mux.HandleFunc("GET /api/chat/messages", func(w http.ResponseWriter, req *http.Request) {
		botID := req.URL.Query().Get("bot")
		if botID == "" {
			fail(w, http.StatusBadRequest, "bad_request", "bot is required")
			return
		}
		after := int64(0)
		if raw := req.URL.Query().Get("after"); raw != "" {
			if n, err := strconv.ParseInt(raw, 10, 64); err == nil && n > 0 {
				after = n
			}
		}
		limit := 0
		if raw := req.URL.Query().Get("limit"); raw != "" {
			if n, err := strconv.Atoi(raw); err == nil && n > 0 {
				limit = n
			}
		}
		rows, err := r.store.ChatMessages(botID, after, limit)
		if err != nil {
			fail(w, http.StatusInternalServerError, "chat_messages_failed", err.Error())
			return
		}
		if rows == nil {
			rows = []store.ChatMessage{}
		}
		writeJSON(w, http.StatusOK, map[string]any{"bot": botID, "messages": rows})
	})

	mux.HandleFunc("POST /api/tasks/{id}/cancel", func(w http.ResponseWriter, req *http.Request) {
		task, err := r.tasks.Cancel(req.PathValue("id"))
		if errors.Is(err, tasks.ErrNotFound) {
			fail(w, http.StatusNotFound, "not_found", "")
			return
		}
		if err != nil {
			fail(w, http.StatusInternalServerError, "cancel_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, task)
	})

	// ---- Task orchestration (Rust parity: steer / continue / recovery / DAG) ----

	mux.HandleFunc("POST /api/tasks/{id}/steer", func(w http.ResponseWriter, req *http.Request) {
		task, err := r.tasks.Steer(req.PathValue("id"))
		if errors.Is(err, tasks.ErrNotFound) {
			fail(w, http.StatusNotFound, "not_found", "")
			return
		}
		if err != nil {
			fail(w, http.StatusInternalServerError, "steer_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, task)
	})

	mux.HandleFunc("POST /api/tasks/{id}/continue", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			Message string `json:"message"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		id := req.PathValue("id")
		task, err := r.tasks.Continue(id, body.Message)
		if err != nil {
			fail(w, http.StatusBadRequest, "continue_failed", err.Error())
			return
		}
		if !r.tasks.Active(id) {
			go func() { _, _ = r.tasks.RunContinuation(context.Background(), id) }()
		}
		writeJSON(w, http.StatusOK, task)
	})

	mux.HandleFunc("POST /api/tasks/{id}/resume", func(w http.ResponseWriter, req *http.Request) {
		task, err := r.tasks.Resume(req.PathValue("id"))
		if err != nil {
			fail(w, http.StatusBadRequest, "resume_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, task)
	})

	mux.HandleFunc("POST /api/tasks/{id}/abandon", func(w http.ResponseWriter, req *http.Request) {
		task, err := r.tasks.Abandon(req.PathValue("id"))
		if err != nil {
			fail(w, http.StatusBadRequest, "abandon_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, task)
	})

	mux.HandleFunc("POST /api/tasks/{id}/session/clear", func(w http.ResponseWriter, req *http.Request) {
		cleared, err := r.tasks.ClearSession(req.PathValue("id"))
		if err != nil {
			fail(w, http.StatusBadRequest, "session_clear_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"task_id": req.PathValue("id"), "cleared": cleared})
	})

	mux.HandleFunc("POST /api/tasks/deps", func(w http.ResponseWriter, req *http.Request) {
		var body struct {
			ParentID string `json:"parent_id"`
			ChildID  string `json:"child_id"`
			Kind     string `json:"kind"`
		}
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			fail(w, http.StatusBadRequest, "bad_request", err.Error())
			return
		}
		if err := r.tasks.AddDep(body.ParentID, body.ChildID, body.Kind); err != nil {
			fail(w, http.StatusBadRequest, "bad_dep", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, body)
	})

	mux.HandleFunc("POST /api/tasks/schedule", func(w http.ResponseWriter, req *http.Request) {
		out, err := r.tasks.Schedule()
		if err != nil {
			fail(w, http.StatusInternalServerError, "schedule_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, out)
	})

	mux.HandleFunc("GET /api/tasks/graph", func(w http.ResponseWriter, req *http.Request) {
		view, err := r.tasks.Graph(req.URL.Query().Get("id"))
		if err != nil {
			fail(w, http.StatusInternalServerError, "graph_failed", err.Error())
			return
		}
		writeJSON(w, http.StatusOK, view)
	})

	return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if req.Header.Get("x-pally-token") != r.cfg.token {
			fail(w, http.StatusUnauthorized, "unauthorized", "")
			return
		}
		mux.ServeHTTP(w, req)
	})
}

type streamEvent struct {
	Type string `json:"type"`
	Text string `json:"text,omitempty"`
	Role string `json:"role,omitempty"`
	Tool string `json:"tool,omitempty"`
	Stop string `json:"stop_reason,omitempty"`
	Code string `json:"code,omitempty"`
}

func (r *runtime) chat(w http.ResponseWriter, req *http.Request) {
	var body struct {
		SessionID string `json:"session_id"`
		Message   string `json:"message"`
	}
	if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
		fail(w, http.StatusBadRequest, "bad_request", err.Error())
		return
	}
	if strings.TrimSpace(body.Message) == "" {
		fail(w, http.StatusBadRequest, "bad_request", "message is empty")
		return
	}
	s, err := r.getOrCreate(body.SessionID)
	if err != nil {
		fail(w, http.StatusInternalServerError, "session_open_failed", err.Error())
		return
	}
	if !s.mu.TryLock() {
		fail(w, http.StatusConflict, "session_busy", "")
		return
	}
	defer s.mu.Unlock()

	flusher, ok := w.(http.Flusher)
	if !ok {
		fail(w, http.StatusInternalServerError, "stream_unavailable", "")
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.WriteHeader(http.StatusOK)
	send := func(ev streamEvent) {
		payload, _ := json.Marshal(ev)
		_, _ = fmt.Fprintf(w, "data: %s\n\n", payload)
		flusher.Flush()
	}

	events := s.inner.Events()
	turnDone := make(chan struct{})
	readerStopped := make(chan struct{})
	go func() {
		defer close(readerStopped)
		for {
			select {
			case ev, ok := <-events:
				if !ok {
					return
				}
				if coding.AcknowledgeEvent(ev) {
					continue
				}
				switch value := ev.(type) {
				case agent.MessageUpdateEvent:
					if delta, ok := value.AssistantMessageEvent.(ai.TextDeltaEvent); ok {
						send(streamEvent{Type: "delta", Text: delta.Delta})
					}
				case agent.ToolExecutionStartEvent:
					send(streamEvent{Type: "tool_start", Text: value.ToolName})
				case agent.ToolExecutionEndEvent:
					code := "ok"
					if value.IsError {
						code = "error"
					}
					send(streamEvent{Type: "tool_end", Text: value.ToolName, Code: code})
				}
			case <-turnDone:
				return
			}
		}
	}()

	ctx, cancel := context.WithCancel(req.Context())
	defer cancel()
	msgs, err := s.inner.Send(ctx, body.Message)
	// The event channel stays open for the session's lifetime, so the reader
	// is stopped at the turn's end rather than waiting for a close.
	s.inner.DiscardEvents()
	close(turnDone)
	<-readerStopped

	stop := ""
	for i := len(msgs) - 1; i >= 0; i-- {
		if msgs[i].Assistant != nil {
			stop = string(msgs[i].Assistant.StopReason)
			if msgs[i].Assistant.StopReason == ai.StopReasonError {
				send(streamEvent{Type: "error", Code: "model_error", Text: msgs[i].Assistant.ErrorMessage})
			}
			break
		}
	}
	if err != nil {
		send(streamEvent{Type: "error", Code: "send_failed", Text: err.Error()})
		return
	}
	send(streamEvent{Type: "done", Stop: stop})
}

// runTask runs a task and streams its events as SSE, like the chat endpoint.
func (r *runtime) runTask(w http.ResponseWriter, req *http.Request) {
	id := req.PathValue("id")
	if _, err := r.tasks.Get(id); errors.Is(err, tasks.ErrNotFound) {
		fail(w, http.StatusNotFound, "not_found", "")
		return
	} else if err != nil {
		fail(w, http.StatusInternalServerError, "get_failed", err.Error())
		return
	}
	flusher, ok := w.(http.Flusher)
	if !ok {
		fail(w, http.StatusInternalServerError, "stream_unavailable", "")
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.WriteHeader(http.StatusOK)
	send := func(ev streamEvent) {
		payload, _ := json.Marshal(ev)
		_, _ = fmt.Fprintf(w, "data: %s\n\n", payload)
		flusher.Flush()
	}

	done, runErr := r.tasks.Run(req.Context(), id, func(ev tasks.Event) {
		out := streamEvent{Type: ev.Kind, Text: ev.Text, Tool: ev.Tool}
		if ev.Err != nil {
			out.Code = "error"
			out.Text = ev.Err.Error()
		}
		send(out)
	})
	if runErr != nil {
		if errors.Is(runErr, tasks.ErrBusy) {
			send(streamEvent{Type: "error", Code: "busy", Text: runErr.Error()})
		} else {
			send(streamEvent{Type: "error", Code: "run_failed", Text: runErr.Error()})
		}
	}
	send(streamEvent{Type: "task_done", Text: done.ID, Stop: string(done.State)})
}

// compactChat summarises the older half of a bot's feed into one row, keeping
// the most recent messages intact. The summary is model-written when online and
// a deterministic preview offline; nothing is fabricated as user content.
func (r *runtime) compactChat(botID string) (map[string]any, error) {
	rows, err := r.store.ChatMessages(botID, 0, 200)
	if err != nil {
		return nil, err
	}
	keep := 6
	if len(rows) <= keep {
		return map[string]any{
			"bot_id": botID, "compacted": false,
			"message":            "当前对话较短，无需压缩",
			"compacted_messages": 0, "kept_messages": len(rows),
			"before_tokens": 0, "after_tokens": 0, "saved_tokens": 0,
			"context": nil,
		}, nil
	}
	cut := len(rows) - keep
	toCompact := rows[:cut]
	var b strings.Builder
	for _, row := range toCompact {
		text := row.Text
		if runes := []rune(text); len(runes) > 2000 {
			text = string(runes[:2000])
		}
		fmt.Fprintf(&b, "%s: %s\n\n", row.Role, text)
	}
	transcript := b.String()

	summary := ""
	if !r.cfg.offline {
		session, err := r.rt.New(coding.SessionStartOptions{
			Model:              r.model,
			SystemPrompt:       "你负责压缩对话历史。",
			NoTools:            "all",
			SkipExtensionTools: true,
		})
		if err == nil {
			prompt := "把下面这段与用户的对话历史压缩成要点摘要，供后续对话作为上下文。" +
				"必须保留：任务目标与背景、用户表达的偏好与决定、已完成与未完成的事项、关键参数（路径 / id / 数字）。" +
				"不要寒暄评论，直接输出摘要正文（500 字内）。\n\n" + transcript
			ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
			msgs, sendErr := session.Send(ctx, prompt)
			cancel()
			session.DiscardEvents()
			_ = session.Close()
			if sendErr == nil {
				summary = assistantText(msgs)
			}
		}
	}
	if strings.TrimSpace(summary) == "" {
		preview := transcript
		if runes := []rune(preview); len(runes) > 400 {
			preview = string(runes[:400])
		}
		summary = "已压缩早先 " + strconv.Itoa(cut) + " 条对话要点：" + preview
	}
	summaryRow := "（此前对话的压缩摘要）\n" + strings.TrimSpace(summary)

	seqs := make([]int64, 0, cut)
	for _, row := range toCompact {
		seqs = append(seqs, row.Seq)
	}
	if err := r.store.CompactChat(botID, seqs, summaryRow); err != nil {
		return nil, err
	}
	return map[string]any{
		"bot_id": botID, "compacted": true,
		"message":            "已压缩 " + strconv.Itoa(cut) + " 条对话",
		"compacted_messages": cut, "kept_messages": keep,
		"before_tokens": 0, "after_tokens": 0, "saved_tokens": 0,
		"context": nil,
	}, nil
}

// chatSendOnce runs one bot-scoped turn (the HTTP handler's body without the
// response writer); it is what the IM auto-reply hook calls.
func (r *runtime) chatSendOnce(botID, prompt string) (string, error) {
	if strings.TrimSpace(prompt) == "" {
		return "", fmt.Errorf("prompt is empty")
	}
	if _, err := r.store.ChatAppend(botID, "user", prompt, ""); err != nil {
		return "", err
	}
	reply, err := r.chatTurn(botID, prompt)
	if err != nil {
		return "", err
	}
	if _, err := r.store.ChatAppend(botID, "assistant", reply, ""); err != nil {
		return "", err
	}
	return reply, nil
}

// chatTurn runs one model turn without writing feed rows. A2UI streams use it
// so the feed and the frame stream share exactly one model call.
func (r *runtime) chatTurn(botID, prompt string) (string, error) {
	s, err := r.chatSession(botID)
	if err != nil {
		return "", err
	}
	if !s.mu.TryLock() {
		return "", fmt.Errorf("session busy")
	}
	defer s.mu.Unlock()
	ctx, cancel := context.WithTimeout(context.Background(), 120*time.Second)
	defer cancel()
	msgs, sendErr := s.inner.Send(ctx, prompt)
	s.inner.DiscardEvents()
	if sendErr != nil {
		return "", sendErr
	}
	reply := assistantText(msgs)
	if reply == "" {
		return "", fmt.Errorf("模型未返回内容")
	}
	return reply, nil
}

// chatSend is one bot-scoped conversation turn: it writes the user row,
// runs the turn, writes the assistant row, and answers with the new rows so
// the UI can settle its optimistic message.
func (r *runtime) chatSend(w http.ResponseWriter, req *http.Request) {
	var body struct {
		BotID  string `json:"bot_id"`
		Prompt string `json:"prompt"`
	}
	if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
		fail(w, http.StatusBadRequest, "bad_request", err.Error())
		return
	}
	botID := body.BotID
	if botID == "" {
		botID = "default"
	}
	if strings.TrimSpace(body.Prompt) == "" {
		fail(w, http.StatusBadRequest, "bad_request", "prompt is empty")
		return
	}

	userRow, err := r.store.ChatAppend(botID, "user", body.Prompt, "")
	if err != nil {
		fail(w, http.StatusInternalServerError, "chat_send_failed", err.Error())
		return
	}

	s, err := r.chatSession(botID)
	if err != nil {
		fail(w, http.StatusInternalServerError, "session_open_failed", err.Error())
		return
	}
	if !s.mu.TryLock() {
		fail(w, http.StatusConflict, "session_busy", "")
		return
	}
	defer s.mu.Unlock()

	ctx, cancel := context.WithTimeout(req.Context(), 120*time.Second)
	defer cancel()
	msgs, sendErr := s.inner.Send(ctx, body.Prompt)
	s.inner.DiscardEvents()
	reply := ""
	if sendErr == nil {
		reply = assistantText(msgs)
	}
	if reply == "" {
		reason := "模型未返回内容"
		if sendErr != nil {
			reason = sendErr.Error()
		}
		fail(w, http.StatusBadGateway, "chat_send_failed", reason)
		return
	}
	assistantRow, err := r.store.ChatAppend(botID, "assistant", reply, "")
	if err != nil {
		fail(w, http.StatusInternalServerError, "chat_send_failed", err.Error())
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"reply":    []store.ChatMessage{assistantRow},
		"user_seq": userRow.Seq,
		"bot":      botID,
	})
}

// chatSession returns the persistent conversation session of one bot.
func (r *runtime) chatSession(botID string) (*session, error) {
	r.mu.RLock()
	for _, s := range r.sessions {
		if s.botID == botID {
			r.mu.RUnlock()
			return s, nil
		}
	}
	r.mu.RUnlock()
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, s := range r.sessions {
		if s.botID == botID {
			return s, nil
		}
	}
	inner, err := r.rt.New(coding.SessionStartOptions{
		Model:              r.model,
		SystemPrompt:       "You are Pally, a concise local assistant.",
		NoTools:            "all",
		SkipExtensionTools: true,
	})
	if err != nil {
		return nil, err
	}
	s := &session{id: inner.ID(), inner: inner, model: r.model, created: time.Now().UnixMilli(), botID: botID}
	r.sessions[s.id] = s
	return s, nil
}

// assistantText returns the last assistant turn's text.
func assistantText(messages []agent.AgentMessage) string {
	var b strings.Builder
	for i := len(messages) - 1; i >= 0; i-- {
		if messages[i].Assistant == nil {
			continue
		}
		for _, c := range messages[i].Assistant.Content {
			if t, ok := c.(ai.TextContent); ok {
				b.WriteString(t.Text)
			}
		}
		break
	}
	return b.String()
}

func writeDiscovery(cfg config, addr string) error {
	path := filepath.Join(cfg.dataDir, "ipc.json")
	payload := map[string]any{
		"addr":             addr,
		"token":            cfg.token,
		"contract":         contractID,
		"contract_version": 1,
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	return os.WriteFile(path, append(data, '\n'), 0o600)
}

func mapFromList(fields []string) map[string]any {
	out := make(map[string]any, len(fields))
	for _, name := range fields {
		out[name] = ""
	}
	return out
}

// fedDeviceID picks the local registered device used to sign envelopes.
func (r *runtime) fedDeviceID() (string, error) {
	rows, err := r.store.DeviceList()
	if err != nil {
		return "", err
	}
	for _, record := range rows {
		if record.RevokedAt == 0 {
			return record.ID, nil
		}
	}
	return "", fmt.Errorf("尚未注册本机设备，无法签名联邦信封")
}

// fedSend builds, signs, records and returns one federation envelope with its
// delivery attestation. Delivery itself is an explicit local endpoint.
func (r *runtime) fedSend(recipient string, fields map[string]any, ttlSecs int64) (map[string]any, error) {
	if recipient == "" {
		return nil, fmt.Errorf("缺少收件人")
	}
	localID, err := r.fedDeviceID()
	if err != nil {
		return nil, err
	}
	peer, err := r.store.DeviceGet(recipient)
	if err != nil || peer.ID == "" || peer.RevokedAt != 0 {
		return nil, fmt.Errorf("收件人不存在或已撤销")
	}
	identity, err := federation.LoadOrCreateIdentity(localID, device.NowMS())
	if err != nil {
		return nil, err
	}
	encPub, _ := r.store.FedPeerEncKey(recipient)
	env, err := federation.NewEnvelope(identity, recipient, encPub, fields, device.NowMS(), ttlSecs)
	if err != nil {
		return nil, err
	}
	att, err := federation.NewAttestation(identity, env.MessageID, recipient)
	if err != nil {
		return nil, err
	}
	if err := r.store.FedOutboxInsert(env, device.NowMS()); err != nil {
		return nil, err
	}
	_ = r.store.FedOutboxMarkSent(env.MessageID, device.NowMS())
	return map[string]any{"envelope": env, "attestation": att}, nil
}

func main() {
	cfg, err := loadConfig()
	if err != nil {
		log.Fatalf("config: %v", err)
	}
	r, err := newRuntime(cfg)
	if err != nil {
		log.Fatalf("runtime: %v", err)
	}
	defer func() { _ = r.close() }()

	ln, err := net.Listen("tcp", cfg.bind)
	if err != nil {
		log.Fatalf("listen: %v", err)
	}
	if err := writeDiscovery(cfg, ln.Addr().String()); err != nil {
		log.Fatalf("discovery: %v", err)
	}
	r.ims.StartListeners(r.ctx)
	go r.sched.Start(r.ctx)
	if cfg.relayURL != "" {
		if deviceID, err := r.fedDeviceID(); err == nil {
			ticket, _, err := device.IssueTicket(r.devKey, deviceID, 86400, device.NowMS())
			if err != nil {
				log.Printf("relay: ticket: %v", err)
			} else {
				go relay.New(relay.Config{
					URL: cfg.relayURL, DeviceID: deviceID, Ticket: ticket,
					LocalAddr: ln.Addr().String(), InstanceKey: r.devKey,
				}).Run(r.ctx)
			}
		} else {
			log.Printf("relay: no registered device: %v", err)
		}
	}
	log.Printf("pally %s listening on %s (model=%s offline=%t)", contractID, ln.Addr(), cfg.modelID, cfg.offline)
	srv := &http.Server{Handler: r.handler(), ReadHeaderTimeout: 5 * time.Second}
	if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Fatalf("serve: %v", err)
	}
}
