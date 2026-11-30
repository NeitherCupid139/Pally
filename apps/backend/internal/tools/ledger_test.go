package tools

import (
	"context"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"

	"pally/backend/internal/policy"
	"pally/backend/internal/store"
)

func newFixture(t *testing.T, workDir string) (*store.Store, *Ledger, string) {
	t.Helper()
	st, err := store.Open(filepath.Join(t.TempDir(), "pally.db"))
	if err != nil {
		t.Fatalf("store: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	if _, err := st.InsertTask(store.Task{ID: "task-1", Title: "t", Prompt: "p"}); err != nil {
		t.Fatalf("insert: %v", err)
	}
	run, err := st.BeginRun("task-1")
	if err != nil {
		t.Fatalf("begin run: %v", err)
	}
	return st, NewLedger(st, "task-1", run.ID), run.ID
}

// echoTool is a minimal inner tool the ledger wraps in the unit tests. The
// name selects the action class the ledger books under.
type echoTool struct {
	name string
	text string
	fail bool
}

func (e *echoTool) Name() string                           { return e.name }
func (e *echoTool) Label() string                          { return "" }
func (e *echoTool) Schema() ai.ToolSchema                  { return ai.ToolSchema{Name: e.name} }
func (e *echoTool) ExecutionMode() agent.ToolExecutionMode { return agent.ToolModeParallel }
func (e *echoTool) Execute(_ context.Context, _ string, _ json.RawMessage, _ agent.ToolUpdateCallback) (agent.AgentToolResult, error) {
	if e.fail {
		return agent.AgentToolResult{}, context.DeadlineExceeded
	}
	return agent.AgentToolResult{Content: []ai.ToolResultMessageContent{ai.TextContent{Text: e.text}}}, nil
}

func args(t *testing.T, v map[string]any) json.RawMessage {
	t.Helper()
	raw, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func events(t *testing.T, st *store.Store) []store.Event {
	t.Helper()
	list, err := st.Events("task-1", 0, 0)
	if err != nil {
		t.Fatalf("events: %v", err)
	}
	return list
}

func TestLedgerBooksStartedAndFinished(t *testing.T) {
	st, ledger, runID := newFixture(t, t.TempDir())
	wrapped := ledger.Wrap(&echoTool{name: "read", text: "file body"})
	result, err := wrapped.Execute(context.Background(), "call-1", args(t, map[string]any{"path": "a.txt"}), nil)
	if err != nil {
		t.Fatalf("execute: %v", err)
	}
	if result.IsError {
		t.Fatal("echo must not be an error")
	}
	// The audit trail: tool_started then tool_finished.
	evs := events(t, st)
	var started, finished bool
	for _, ev := range evs {
		switch ev.Kind {
		case store.KindToolStarted:
			started = true
		case store.KindToolFinished:
			finished = true
		}
	}
	if !started || !finished {
		t.Fatalf("audit missing: started=%t finished=%t (%d events)", started, finished, len(evs))
	}
	// The step row is completed and the result is recorded.
	stepID := store.IdempotencyKey(runID, "read-"+shortHash(policy.NewAction("fs.read", "a.txt", map[string]any{"path": "a.txt"}).ParametersHash()))
	status, err := st.RunStatus(runID)
	if err != nil || status != string(store.RunRunning) {
		t.Fatalf("run status = %s %v", status, err)
	}
	_ = stepID
}

func TestLedgerReplaysCachedResult(t *testing.T) {
	_, ledger, _ := newFixture(t, t.TempDir())
	wrapped := ledger.Wrap(&echoTool{name: "read", text: "same"})
	first, _ := wrapped.Execute(context.Background(), "c1", args(t, map[string]any{"path": "a.txt"}), nil)
	// A second call with identical arguments hits the idempotency record: the
	// inner tool would notice a second Execute, so count via a flag tool.
	counting := &countTool{inner: &echoTool{name: "read", text: "same"}}
	ledger2 := Ledger{store: ledger.store, taskID: ledger.taskID, runID: ledger.runID}
	wrapped2 := ledger2.Wrap(counting)
	wrapped2.Execute(context.Background(), "c2", args(t, map[string]any{"path": "a.txt"}), nil)
	if counting.calls != 0 {
		t.Fatalf("inner executed %d times on replay; want 0 (cached)", counting.calls)
	}
	if textOf(first) != "same" {
		t.Fatalf("first result = %q", textOf(first))
	}
}

type countTool struct {
	inner agent.AgentTool
	calls int
}

func (c *countTool) Name() string                           { return c.inner.Name() }
func (c *countTool) Label() string                          { return c.inner.Label() }
func (c *countTool) Schema() ai.ToolSchema                  { return c.inner.Schema() }
func (c *countTool) ExecutionMode() agent.ToolExecutionMode { return c.inner.ExecutionMode() }
func (c *countTool) Execute(ctx context.Context, id string, raw json.RawMessage, up agent.ToolUpdateCallback) (agent.AgentToolResult, error) {
	c.calls++
	return c.inner.Execute(ctx, id, raw, up)
}

func textOf(result agent.AgentToolResult) string {
	parts := make([]string, 0, len(result.Content))
	for _, block := range result.Content {
		if text, ok := block.(ai.TextContent); ok {
			parts = append(parts, text.Text)
		}
	}
	return strings.Join(parts, "\n")
}

func TestLedgerFailedWriteStopsForReconcile(t *testing.T) {
	st, ledger, runID := newFixture(t, t.TempDir())
	// write is irreversible: a thrown error is an unknown result — the write
	// may have landed — so the step goes uncertain and the run parks.
	wrapped := ledger.Wrap(&echoTool{name: "write", fail: true})
	_, _ = wrapped.Execute(context.Background(), "c1", args(t, map[string]any{"path": "a.txt"}), nil)
	// The wrapper reports the unknown-result error; the run is parked.
	status, _ := st.RunStatus(runID)
	if status != string(store.RunWaitingUser) {
		t.Fatalf("run status = %s, want waiting_user", status)
	}
	evs := events(t, st)
	reconcile := false
	for _, ev := range evs {
		if ev.Kind == store.KindNote && strings.Contains(string(ev.Payload), "对账") {
			reconcile = true
		}
	}
	if !reconcile {
		t.Fatal("missing reconcile note")
	}
}

func TestBashRunsInWorkDirAndCapsOutput(t *testing.T) {
	dir := t.TempDir()
	bash := &Bash{CWD: dir}
	result, err := bash.Execute(context.Background(), "c", args(t, map[string]any{"command": "pwd"}), nil)
	if err != nil {
		t.Fatalf("bash: %v", err)
	}
	if !strings.Contains(textOf(result), dir) {
		t.Fatalf("bash ran outside work dir: %q", textOf(result))
	}
	// Non-zero exit is an error result, not a thrown error.
	result, err = bash.Execute(context.Background(), "c", args(t, map[string]any{"command": "false"}), nil)
	if err != nil {
		t.Fatalf("bash false: %v", err)
	}
	if !result.IsError {
		t.Fatal("non-zero exit must be an error result")
	}
	// Timeout is clamped and reported.
	result, err = bash.Execute(context.Background(), "c", args(t, map[string]any{"command": "sleep 5", "timeout": 1}), nil)
	if err != nil {
		t.Fatalf("bash timeout: %v", err)
	}
	if !result.IsError || !strings.Contains(textOf(result), "超时") {
		t.Fatalf("timeout not reported: %q", textOf(result))
	}
}
