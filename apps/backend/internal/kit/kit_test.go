package kit

import (
	"context"
	"encoding/json"
	"path/filepath"
	"sync/atomic"
	"testing"

	"pally/backend/internal/store"
)

type atomicBool = atomic.Bool

func fixture(t *testing.T) (*store.Store, string) {
	t.Helper()
	st, err := store.Open(filepath.Join(t.TempDir(), "pally.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = st.Close() })
	if _, err := st.InsertTask(store.Task{ID: "t1", Title: "t", Prompt: "p"}); err != nil {
		t.Fatal(err)
	}
	return st, "t1"
}

func newFlag() *atomicBool { return &atomicBool{} }

func TestTodoAddUpdateList(t *testing.T) {
	st, taskID := fixture(t)
	tool := &TodoTool{store: st, taskID: taskID}
	raw, _ := json.Marshal(map[string]any{"action": "add", "content": "读文件"})
	result, err := tool.Execute(context.Background(), "c1", raw, nil)
	if err != nil || result.IsError {
		t.Fatalf("add = %+v %v", result, err)
	}
	rows, _ := st.Todos(taskID)
	if len(rows) != 1 {
		t.Fatalf("rows = %+v", rows)
	}
	raw, _ = json.Marshal(map[string]any{"action": "update", "id": rows[0].ID, "status": "completed"})
	if _, err := tool.Execute(context.Background(), "c2", raw, nil); err != nil {
		t.Fatal(err)
	}
	rows, _ = st.Todos(taskID)
	if rows[0].Status != "completed" {
		t.Fatalf("status = %s", rows[0].Status)
	}
	// Missing content is an error result, not a panic.
	raw, _ = json.Marshal(map[string]any{"action": "add"})
	result, _ = tool.Execute(context.Background(), "c3", raw, nil)
	if !result.IsError {
		t.Fatal("add without content must be an error result")
	}
}

func TestGoalStartOverwrites(t *testing.T) {
	st, taskID := fixture(t)
	tool := &GoalTool{store: st, taskID: taskID}
	raw, _ := json.Marshal(map[string]any{"action": "start", "statement": "整理目录"})
	if _, err := tool.Execute(context.Background(), "c1", raw, nil); err != nil {
		t.Fatal(err)
	}
	raw, _ = json.Marshal(map[string]any{"action": "start", "statement": "写文档"})
	if _, err := tool.Execute(context.Background(), "c2", raw, nil); err != nil {
		t.Fatal(err)
	}
	statement, _, ok, _ := st.GoalActive(taskID)
	if !ok || statement != "写文档" {
		t.Fatalf("active goal = %q %v", statement, ok)
	}
}

func TestPlanModeToggles(t *testing.T) {
	start := &PlanModeStartTool{flag: newFlag()}
	complete := &PlanModeCompleteTool{flag: start.flag}
	if _, err := start.Execute(context.Background(), "c1", nil, nil); err != nil {
		t.Fatal(err)
	}
	if !start.flag.Load() {
		t.Fatal("plan mode must be on")
	}
	raw, _ := json.Marshal(map[string]any{"plan": "## 方案"})
	result, _ := complete.Execute(context.Background(), "c2", raw, nil)
	if result.IsError || start.flag.Load() {
		t.Fatalf("complete = %+v on=%v", result, start.flag.Load())
	}
}

func TestAskHubRoundtrip(t *testing.T) {
	hub := NewAskHub()
	id, reply := hub.Open("t1", map[string]any{"kind": "input", "question": "继续吗？"})
	pending := hub.Pending()
	if len(pending) != 1 || pending[0]["request_id"] != id {
		t.Fatalf("pending = %+v", pending)
	}
	if err := hub.Answer(id, nil, "继续"); err != nil {
		t.Fatal(err)
	}
	answer := <-reply
	if answer.Text != "继续" {
		t.Fatalf("answer = %+v", answer)
	}
	if len(hub.Pending()) != 0 {
		t.Fatal("answered question must leave the hub")
	}
	if err := hub.Answer("nope", nil, ""); err == nil {
		t.Fatal("unknown question must be refused")
	}
}
