// Package scheduler decides when a DAG task may run and propagates upstream
// terminal failures. It never executes a task (ADR-0009).
package scheduler

import (
	"pally/backend/internal/store"
)

// Outcome is one deterministic scheduling pass.
type Outcome struct {
	Admitted   []string `json:"admitted"`
	Propagated []string `json:"propagated"`
	Waiting    []string `json:"waiting"`
	Settled    []string `json:"settled"`
}

// Scheduler reads dependency edges from the store.
type Scheduler struct {
	store *store.Store
}

func New(st *store.Store) *Scheduler { return &Scheduler{store: st} }

// Tick performs one idempotent pass over all DAG children.
func (s *Scheduler) Tick() (Outcome, error) {
	out := Outcome{Admitted: []string{}, Propagated: []string{}, Waiting: []string{}, Settled: []string{}}
	children, err := s.store.ListDepChildren()
	if err != nil {
		return out, err
	}
	for _, id := range children {
		task, err := s.store.GetTask(id)
		if err != nil {
			return out, err
		}
		if task.ID == "" {
			continue
		}
		if task.State.IsTerminal() {
			out.Settled = append(out.Settled, id)
			continue
		}
		parents, err := s.store.TaskParents(id)
		if err != nil || len(parents) == 0 {
			continue
		}
		if reason := s.upstreamFailure(parents); reason != "" {
			if err := s.propagate(id, reason); err != nil {
				return out, err
			}
			out.Propagated = append(out.Propagated, id)
			continue
		}
		ok, err := s.store.DepsSatisfied(id)
		if err != nil {
			return out, err
		}
		if ok {
			out.Admitted = append(out.Admitted, id)
		} else {
			out.Waiting = append(out.Waiting, id)
		}
	}
	return out, nil
}

// IsAdmissible answers whether a task's dependencies currently allow a run.
// A task with no parents is always admissible.
func (s *Scheduler) IsAdmissible(id string) (bool, error) {
	parents, err := s.store.TaskParents(id)
	if err != nil || len(parents) == 0 {
		return err == nil, err
	}
	if s.upstreamFailure(parents) != "" {
		return false, nil
	}
	return s.store.DepsSatisfied(id)
}

// upstreamFailure returns the first non-success terminal reason among parents.
// An interrupted parent is deliberately not a failure.
func (s *Scheduler) upstreamFailure(parents []string) string {
	for _, id := range parents {
		parent, err := s.store.GetTask(id)
		if err != nil || parent.ID == "" {
			continue
		}
		switch parent.State {
		case store.StateFailed:
			return "upstream_failed"
		case store.StateTimedOut:
			return "upstream_timed_out"
		case store.StateCancelled, store.StateRejected:
			return "upstream_cancelled"
		}
	}
	return ""
}

func (s *Scheduler) propagate(childID, reason string) error {
	task, err := s.store.GetTask(childID)
	if err != nil || task.ID == "" || task.State.IsTerminal() {
		return err
	}
	target := store.StateFailed
	if reason == "upstream_cancelled" {
		target = store.StateCancelled
	}
	// waiting_approval cannot jump straight to a terminal state; leave the
	// gate through its legal interrupted branch first.
	if task.State == store.StateWaitingApproval {
		if _, err := s.store.Transition(childID, store.StateInterrupted); err != nil {
			return err
		}
	}
	if _, err := s.store.Transition(childID, target); err != nil {
		return err
	}
	if err := s.store.SetError(childID, reason); err != nil {
		return err
	}
	_, err = s.store.AppendEvent(childID, store.KindDependencyPropagated,
		map[string]any{"type": store.KindDependencyPropagated, "reason": reason})
	return err
}
