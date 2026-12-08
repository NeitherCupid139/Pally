package store

import (
	"database/sql"
	"path/filepath"
	"testing"

	_ "modernc.org/sqlite"
)

func openTemp(t *testing.T) *Store {
	t.Helper()
	s, err := Open(filepath.Join(t.TempDir(), "pally.db"))
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	t.Cleanup(func() { _ = s.Close() })
	return s
}

func TestStateParseUnknownIsError(t *testing.T) {
	if _, err := ParseState("queued"); err != nil {
		t.Fatalf("ParseState(queued): %v", err)
	}
	if _, err := ParseState("nonsense"); err == nil {
		t.Fatal("ParseState(nonsense) should fail: an unknown state is never a silent downgrade")
	}
}

func TestStateTransitionTable(t *testing.T) {
	cases := []struct {
		from, to State
		legal    bool
	}{
		{StateQueued, StateRunning, true},
		{StateQueued, StateTimedOut, true},
		{StateQueued, StateCancelled, true},
		{StateQueued, StateFailed, true},
		{StateQueued, StateSucceeded, false},
		{StateRunning, StateWaitingApproval, true},
		{StateRunning, StateSucceeded, true},
		{StateRunning, StateFailed, true},
		{StateRunning, StateInterrupted, true},
		{StateRunning, StateRejected, false},
		{StateWaitingApproval, StateRunning, true},
		{StateWaitingApproval, StateRejected, true},
		{StateWaitingApproval, StateSucceeded, false},
		{StateInterrupted, StateRunning, true},
		{StateInterrupted, StateFailed, true},
		{StateInterrupted, StateSucceeded, false},
		{StateSucceeded, StateRunning, false},
		{StateFailed, StateRunning, false},
		{StateCancelled, StateRunning, false},
		{StateRejected, StateRunning, false},
		{StateTimedOut, StateRunning, false},
		{StateRunning, StateRunning, false},
	}
	for _, c := range cases {
		if got := c.from.CanTransitionTo(c.to); got != c.legal {
			t.Errorf("%s → %s = %v, want %v", c.from, c.to, got, c.legal)
		}
	}
}

func TestTerminalAndNeedsHuman(t *testing.T) {
	for _, s := range []State{StateSucceeded, StateFailed, StateCancelled, StateTimedOut, StateRejected} {
		if !s.IsTerminal() {
			t.Errorf("%s should be terminal", s)
		}
		if s.NeedsHuman() {
			t.Errorf("%s should not need a human", s)
		}
	}
	for _, s := range []State{StateWaitingApproval, StateInterrupted} {
		if !s.NeedsHuman() {
			t.Errorf("%s should need a human", s)
		}
	}
}

func TestInsertTaskWritesEventAndSeq(t *testing.T) {
	s := openTemp(t)
	task, err := s.InsertTask(Task{ID: NewID(), Title: "标题", Prompt: "提示"})
	if err != nil {
		t.Fatalf("InsertTask: %v", err)
	}
	if task.State != StateQueued {
		t.Fatalf("state = %q, want queued", task.State)
	}
	if task.Seq != 1 {
		t.Fatalf("seq = %d, want 1", task.Seq)
	}
	events, err := s.Events(task.ID, 0, 0)
	if err != nil {
		t.Fatalf("Events: %v", err)
	}
	if len(events) != 1 {
		t.Fatalf("events = %d, want 1", len(events))
	}
	if events[0].Kind != KindTaskCreated {
		t.Fatalf("kind = %q, want %q", events[0].Kind, KindTaskCreated)
	}
	if events[0].SchemaVersion != EventSchemaVersion {
		t.Fatalf("schema_version = %d, want %d", events[0].SchemaVersion, EventSchemaVersion)
	}
}

func TestTransitionIsRecordedAndIllegalMoveRejected(t *testing.T) {
	s := openTemp(t)
	task, err := s.InsertTask(Task{ID: NewID(), Title: "t", Prompt: "p"})
	if err != nil {
		t.Fatalf("InsertTask: %v", err)
	}
	if _, err := s.Transition(task.ID, StateRunning); err != nil {
		t.Fatalf("Transition(running): %v", err)
	}
	// running → rejected is illegal (only an approval gate may reject); it
	// must change nothing.
	if _, err := s.Transition(task.ID, StateRejected); err == nil {
		t.Fatal("illegal transition should fail")
	}
	stored, err := s.GetTask(task.ID)
	if err != nil {
		t.Fatalf("GetTask: %v", err)
	}
	if stored.State != StateRunning {
		t.Fatalf("state = %q, want running (an illegal move must not change it)", stored.State)
	}
	events, err := s.Events(task.ID, 0, 0)
	if err != nil {
		t.Fatalf("Events: %v", err)
	}
	if len(events) != 2 {
		t.Fatalf("events = %d, want 2 (created + one change)", len(events))
	}
	last := events[1]
	if last.Kind != KindStateChanged {
		t.Fatalf("kind = %q, want %q", last.Kind, KindStateChanged)
	}
	if last.Seq != 2 {
		t.Fatalf("seq = %d, want 2 (monotonic within the task)", last.Seq)
	}
}

func TestEventsAfterSeq(t *testing.T) {
	s := openTemp(t)
	task, _ := s.InsertTask(Task{ID: NewID(), Title: "t", Prompt: "p"})
	if _, err := s.Transition(task.ID, StateRunning); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Transition(task.ID, StateSucceeded); err != nil {
		t.Fatal(err)
	}
	events, err := s.Events(task.ID, 1, 0)
	if err != nil {
		t.Fatal(err)
	}
	if len(events) != 2 {
		t.Fatalf("events after seq 1 = %d, want 2", len(events))
	}
	if events[0].Seq != 2 {
		t.Fatalf("first seq = %d, want 2", events[0].Seq)
	}
}

func TestMigrationIsIdempotentAndVersioned(t *testing.T) {
	path := filepath.Join(t.TempDir(), "pally.db")
	first, err := Open(path)
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	version, err := first.SchemaVersion()
	if err != nil {
		t.Fatalf("SchemaVersion: %v", err)
	}
	if version != 1 {
		t.Fatalf("version = %d, want 1", version)
	}
	_ = first.Close()

	// Reopening an existing database must not re-run anything.
	second, err := Open(path)
	if err != nil {
		t.Fatalf("reopen: %v", err)
	}
	defer second.Close()
	version2, _ := second.SchemaVersion()
	if version2 != version {
		t.Fatalf("version after reopen = %d, want %d", version2, version)
	}
}

func TestOlderDatabaseIsReplaced(t *testing.T) {
	path := filepath.Join(t.TempDir(), "pally.db")
	// A database from an older layout carries a version the store no longer
	// knows; it is replaced instead of upgraded.
	db, err := sql.Open("sqlite", "file:"+path)
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	if _, err := db.Exec("CREATE TABLE tasks (id TEXT PRIMARY KEY)"); err != nil {
		t.Fatalf("create: %v", err)
	}
	if _, err := db.Exec("PRAGMA user_version = 7"); err != nil {
		t.Fatalf("version: %v", err)
	}
	db.Close()

	st, err := Open(path)
	if err != nil {
		t.Fatalf("Open: %v", err)
	}
	defer st.Close()
	var name string
	if err := st.DB().QueryRow("SELECT name FROM sqlite_master WHERE type='table' AND name='tasks'").Scan(&name); err != nil {
		t.Fatalf("tasks table: %v", err)
	}
	version, _ := st.SchemaVersion()
	if version != 1 {
		t.Fatalf("version = %d, want 1", version)
	}
}
