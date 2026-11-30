package approval

import (
	"context"
	"database/sql"
	"errors"
	"path/filepath"
	"testing"
	"time"

	"pally/backend/internal/policy"
)

func newService(t *testing.T) *Service {
	t.Helper()
	db, err := sql.Open("sqlite", "file:"+filepath.Join(t.TempDir(), "pally.db"))
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	svc, err := New(db)
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	return svc
}

func writeAction(params map[string]any) policy.Action {
	return policy.NewAction("fs.write", "a.txt", params)
}

func TestRequestReusesIdenticalPendingBinding(t *testing.T) {
	svc := newService(t)
	now := int64(1_000)
	first, err := svc.Request("task-1", writeAction(map[string]any{"x": 1}), policy.R2, now)
	if err != nil {
		t.Fatalf("Request: %v", err)
	}
	again, err := svc.Request("task-1", writeAction(map[string]any{"x": 1}), policy.R2, now+100)
	if err != nil {
		t.Fatalf("Request again: %v", err)
	}
	if first.ID != again.ID {
		t.Fatal("an identical pending binding must be reused, not duplicated")
	}
}

func TestChangedParametersCreateANewRequest(t *testing.T) {
	svc := newService(t)
	now := int64(1_000)
	first, _ := svc.Request("task-1", writeAction(map[string]any{"x": 1}), policy.R2, now)
	second, _ := svc.Request("task-1", writeAction(map[string]any{"x": 2}), policy.R2, now)
	if first.ID == second.ID {
		t.Fatal("different parameters are a different binding")
	}
}

func TestTTLShrinksWithRisk(t *testing.T) {
	if TTLFor(policy.R0) != 0 {
		t.Fatal("R0 needs no window")
	}
	if !(TTLFor(policy.R1) > TTLFor(policy.R2) && TTLFor(policy.R2) > TTLFor(policy.R3)) {
		t.Fatalf("higher risk must mean a shorter window: R1=%d R2=%d R3=%d",
			TTLFor(policy.R1), TTLFor(policy.R2), TTLFor(policy.R3))
	}
}

func TestApproveRequiresMatchingHash(t *testing.T) {
	svc := newService(t)
	now := int64(1_000)
	req, _ := svc.Request("task-1", writeAction(map[string]any{"x": 1}), policy.R2, now)
	// A stale hash (the parameters changed meanwhile) must not approve.
	if _, err := svc.Approve(req.ID, writeAction(map[string]any{"x": 2}), now+10); !errors.Is(err, ErrHashMismatch) {
		t.Fatalf("approve with a changed hash should fail with ErrHashMismatch, got %v", err)
	}
	still, _ := svc.Get(req.ID)
	if still.Status != StatusPending {
		t.Fatalf("a failed approval must stay pending, got %s", still.Status)
	}
	ok, err := svc.Approve(req.ID, writeAction(map[string]any{"x": 1}), now+20)
	if err != nil {
		t.Fatalf("approve: %v", err)
	}
	if ok.Status != StatusApproved || ok.DecidedAt == 0 {
		t.Fatalf("approve should seal the request: %+v", ok)
	}
}

func TestDenySealsWithReason(t *testing.T) {
	svc := newService(t)
	now := int64(1_000)
	req, _ := svc.Request("task-1", writeAction(nil), policy.R2, now)
	denied, err := svc.Deny(req.ID, "不需要", now+10)
	if err != nil {
		t.Fatalf("Deny: %v", err)
	}
	if denied.Status != StatusDenied || denied.Reason != "不需要" {
		t.Fatalf("deny should record the reason: %+v", denied)
	}
}

func TestDecideIsIdempotent(t *testing.T) {
	svc := newService(t)
	now := int64(1_000)
	req, _ := svc.Request("task-1", writeAction(nil), policy.R2, now)
	first, _ := svc.Deny(req.ID, "first", now+10)
	// A second decision must not rewrite the first.
	second, err := svc.Deny(req.ID, "second", now+20)
	if err != nil {
		t.Fatalf("second Deny should not fail: %v", err)
	}
	if second.Reason != first.Reason || second.DecidedAt != first.DecidedAt {
		t.Fatalf("the first decision must be kept: first=%+v second=%+v", first, second)
	}
}

func TestExpiryMarksAndShortensTheWait(t *testing.T) {
	svc := newService(t)
	now := policy.NowMS()
	req, err := svc.Request("task-1", writeAction(nil), policy.R3, now)
	if err != nil {
		t.Fatalf("Request: %v", err)
	}
	if req.ExpiresAt <= now {
		t.Fatalf("R3 must get a window: expires=%d now=%d", req.ExpiresAt, now)
	}
	// A request whose window has already passed is marked expired by the
	// next wait (the waiter re-checks the store, so an old pending row is
	// sealed without a decision).
	past, err := svc.Request("task-1", writeAction(map[string]any{"past": true}), policy.R3, now-TTLFor(policy.R3)*1000-1000)
	if err != nil {
		t.Fatalf("Request past: %v", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	decided, err := svc.WaitDecided(ctx, past.ID)
	if err != nil {
		t.Fatalf("WaitDecided: %v", err)
	}
	if decided.Status != StatusExpired {
		t.Fatalf("status = %q, want expired", decided.Status)
	}
	// The live request is still pending after that pass.
	still, err := svc.Get(req.ID)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if still.Status != StatusPending {
		t.Fatalf("a live request must stay pending, got %q", still.Status)
	}
}

func TestWaitDecidedReturnsOnApprove(t *testing.T) {
	svc := newService(t)
	now := policy.NowMS()
	req, _ := svc.Request("task-1", writeAction(nil), policy.R2, now)

	done := make(chan Request, 1)
	go func() {
		decided, err := svc.WaitDecided(context.Background(), req.ID)
		if err != nil {
			t.Errorf("WaitDecided: %v", err)
			close(done)
			return
		}
		done <- decided
	}()
	time.Sleep(50 * time.Millisecond)
	if _, err := svc.Approve(req.ID, writeAction(nil), policy.NowMS()); err != nil {
		t.Fatalf("Approve: %v", err)
	}
	select {
	case decided, ok := <-done:
		if !ok {
			t.Fatal("waiter closed without a result")
		}
		if decided.Status != StatusApproved {
			t.Fatalf("waiter saw %q, want approved", decided.Status)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("the waiter was not woken by the decision")
	}
}

func TestSweepExpired(t *testing.T) {
	svc := newService(t)
	now := policy.NowMS()
	req, _ := svc.Request("task-1", writeAction(nil), policy.R2, now)
	n, err := svc.SweepExpired(req.ExpiresAt + 1)
	if err != nil {
		t.Fatalf("SweepExpired: %v", err)
	}
	if n != 1 {
		t.Fatalf("swept %d rows, want 1", n)
	}
	got, _ := svc.Get(req.ID)
	if got.Status != StatusExpired {
		t.Fatalf("status = %q, want expired", got.Status)
	}
	// A second sweep has nothing to do.
	n2, _ := svc.SweepExpired(req.ExpiresAt + 2)
	if n2 != 0 {
		t.Fatalf("second sweep touched %d rows, want 0", n2)
	}
}
