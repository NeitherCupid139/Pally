package gate

import (
	"context"
	"database/sql"
	"encoding/json"
	"path/filepath"
	"testing"
	"time"

	"github.com/MichaelKinsy/PiG/agent"

	"pally/backend/internal/approval"
	"pally/backend/internal/policy"
	"pally/backend/internal/store"
)

type fixture struct {
	gate      *Gate
	engine    *policy.Engine
	approvals *approval.Service
	st        *store.Store
	db        *sql.DB
}

func newFixture(t *testing.T, workDir string) *fixture {
	t.Helper()
	dir := t.TempDir()
	db, err := sql.Open("sqlite", "file:"+filepath.Join(dir, "pally.db"))
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	st, err := store.Open(filepath.Join(dir, "pally.db"))
	if err != nil {
		t.Fatalf("store: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	svc, err := approval.New(db)
	if err != nil {
		t.Fatalf("approval: %v", err)
	}
	engine := policy.PermissiveLocal()
	engine.WorkDir = workDir
	if _, err := st.InsertTask(store.Task{ID: "task-1", Title: "t", Prompt: "p"}); err != nil {
		t.Fatalf("insert task: %v", err)
	}
	g := New(engine, svc, st, "task-1", nil, nil)
	return &fixture{gate: g, engine: engine, approvals: svc, st: st, db: db}
}

func args(t *testing.T, v map[string]any) json.RawMessage {
	t.Helper()
	raw, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

func TestHookAllowsR0ReadInsideWorkDir(t *testing.T) {
	f := newFixture(t, "/work")
	hook := f.gate.Hook()
	result := hook(context.Background(), "call-1", "read", args(t, map[string]any{"path": "/work/a.txt"}))
	if result.Block || result.Err != nil {
		t.Fatalf("an R0 read inside the root must pass: %+v", result)
	}
	events, _ := f.st.Events("task-1", 0, 0)
	found := false
	for _, ev := range events {
		if ev.Kind == store.KindPolicyEvaluated {
			found = true
			var payload map[string]any
			if err := json.Unmarshal(ev.Payload, &payload); err != nil {
				t.Fatal(err)
			}
			if payload["risk"] != string(policy.R0) || payload["allowed"] != true {
				t.Fatalf("the audit row must record the verdict: %v", payload)
			}
		}
	}
	if !found {
		t.Fatal("a policy_evaluated event must be written")
	}
}

func TestHookBlocksTraversalWithoutApproval(t *testing.T) {
	f := newFixture(t, "/work")
	hook := f.gate.Hook()
	result := hook(context.Background(), "call-1", "write", args(t, map[string]any{"path": "../../etc/passwd"}))
	if !result.Block {
		t.Fatal("a traversal write must be blocked")
	}
	pending, _ := f.approvals.Pending("task-1")
	if len(pending) != 0 {
		t.Fatal("a boundary denial is never approvable, so no request may exist")
	}
}

func TestHookStopsForApprovalThenApproves(t *testing.T) {
	f := newFixture(t, "/work")
	var requested []approval.Request
	f.gate.onApprovalNeeded = func(req approval.Request) {
		requested = append(requested, req)
	}
	hook := f.gate.Hook()

	// bash is R2: under ask mode it must stop for approval. Run the hook in a
	// goroutine, approve from the test, and watch it pass.
	type outcome struct {
		result agent.ToolCallHookResult
		err    error
	}
	done := make(chan outcome, 1)
	go func() {
		result := hook(context.Background(), "call-1", "bash", args(t, map[string]any{"command": "ls"}))
		done <- outcome{result: result}
	}()

	var req approval.Request
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		pending, _ := f.approvals.Pending("task-1")
		if len(pending) > 0 {
			req = pending[0]
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if req.ID == "" {
		t.Fatal("an R2 call must create an approval request")
	}
	if _, err := f.approvals.Approve(req.ID, policy.NewAction("shell.exec", "ls", map[string]any{"command": "ls"}), policy.NowMS()); err != nil {
		t.Fatalf("approve: %v", err)
	}
	select {
	case out := <-done:
		if out.result.Block || out.result.Err != nil {
			t.Fatalf("an approved call must pass: %+v", out.result)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("the hook did not return after approval")
	}
	if len(requested) != 1 {
		t.Fatalf("approval callbacks = %d, want 1", len(requested))
	}
}

func TestHookReturnsOnDenial(t *testing.T) {
	f := newFixture(t, "/work")
	hook := f.gate.Hook()
	done := make(chan agent.ToolCallHookResult, 1)
	go func() {
		done <- hook(context.Background(), "call-1", "bash", args(t, map[string]any{"command": "ls"}))
	}()
	var req approval.Request
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		pending, _ := f.approvals.Pending("task-1")
		if len(pending) > 0 {
			req = pending[0]
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if _, err := f.approvals.Deny(req.ID, "不要跑", policy.NowMS()); err != nil {
		t.Fatalf("deny: %v", err)
	}
	select {
	case result := <-done:
		if !result.Block {
			t.Fatal("a denied call must be blocked")
		}
		if result.Err == nil || !contains(result.Err.Error(), "人工拒绝") {
			t.Fatalf("the model must see the refusal: %v", result.Err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("the hook did not return after the denial")
	}
}

func TestSensitiveParamsEscalateToR3(t *testing.T) {
	f := newFixture(t, "/work")
	hook := f.gate.Hook()
	// A command mentioning a credential is R3 even though bash is R2.
	done := make(chan agent.ToolCallHookResult, 1)
	go func() {
		done <- hook(context.Background(), "call-1", "bash", args(t, map[string]any{"command": "cat .env"}))
	}()
	var req approval.Request
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		pending, _ := f.approvals.Pending("task-1")
		if len(pending) > 0 {
			req = pending[0]
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if req.ID == "" {
		t.Fatal("an escalated call must stop for approval")
	}
	if req.Risk != string(policy.R3) {
		t.Fatalf("risk = %q, want R3", req.Risk)
	}
	_, _ = f.approvals.Deny(req.ID, "cleanup", policy.NowMS())
	<-done
}

func contains(haystack, needle string) bool {
	return len(haystack) >= len(needle) && (haystack == needle ||
		(len(needle) > 0 && indexOf(haystack, needle) >= 0))
}

func indexOf(haystack, needle string) int {
	for i := 0; i+len(needle) <= len(haystack); i++ {
		if haystack[i:i+len(needle)] == needle {
			return i
		}
	}
	return -1
}
