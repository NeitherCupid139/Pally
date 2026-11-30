// Task orchestration ported from the Rust backend: steering, continuation,
// human recovery, DAG edges and session cleanup. Every state change still goes
// through Store.Transition; nothing here writes a task state directly.
package tasks

import (
	"context"
	"fmt"
	"os"
	"strings"
	"time"

	"pally/backend/internal/scheduler"
	"pally/backend/internal/store"
)

// Steer marks a task as steered without changing its state. The marker is part
// of the title so the UI and the audit trail can see it.
func (s *Service) Steer(id string) (store.Task, error) {
	task, err := s.Get(id)
	if err != nil {
		return store.Task{}, err
	}
	if strings.Contains(task.Title, "[steer]") {
		return task, nil
	}
	title := task.Title
	if strings.HasPrefix(title, "bot:") {
		parts := strings.SplitN(title, ":", 3)
		if len(parts) >= 3 {
			title = fmt.Sprintf("%s:%s:[steer]:%s", parts[0], parts[1], parts[2])
		} else {
			title += ":[steer]"
		}
	} else {
		title = "[steer]:" + title
	}
	return s.store.UpdateTitle(id, title)
}

// Continue queues a follow-up message. A queued task starts a new turn in the
// caller; an already running task receives it at the start of the next turn.
// waiting_approval and interrupted are deliberate stops: approve or recover
// first, so a continuation never bypasses either gate.
func (s *Service) Continue(id, message string) (store.Task, error) {
	message = strings.TrimSpace(message)
	if message == "" {
		return store.Task{}, fmt.Errorf("message 不能为空")
	}
	task, err := s.Get(id)
	if err != nil {
		return store.Task{}, err
	}
	if task.State.IsTerminal() {
		return store.Task{}, fmt.Errorf("任务已处于终态（%s），不能续跑", task.State)
	}
	if task.State != store.StateQueued && task.State != store.StateRunning {
		return store.Task{}, fmt.Errorf("任务处于 %s，先处理审批或恢复任务再续跑", task.State)
	}
	s.mu.Lock()
	s.queued[id] = append(s.queued[id], message)
	s.mu.Unlock()
	return task, nil
}

// Active reports whether a task currently has a running turn.
func (s *Service) Active(id string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, ok := s.runs[id]
	return ok
}

// Resume is the explicit human action that leaves interrupted. It never
// replays side effects: the caller still has to run the task afterwards, and
// the run's idempotency ledger protects that run.
func (s *Service) Resume(id string) (store.Task, error) {
	task, err := s.Get(id)
	if err != nil {
		return store.Task{}, err
	}
	if task.State != store.StateInterrupted {
		return store.Task{}, fmt.Errorf("只有 interrupted 任务可以人工恢复")
	}
	run, err := s.store.LatestRun(id)
	if err != nil {
		return store.Task{}, err
	}
	if run.ID != "" && run.Status == string(store.RunWaitingUser) {
		return store.Task{}, fmt.Errorf("waiting_user 必须先完成声明的用户动作；不能直接 resume")
	}
	resumed, err := s.store.Transition(id, store.StateRunning)
	if err != nil {
		return store.Task{}, err
	}
	if run.ID != "" && run.Status == string(store.RunFailed) {
		if err := s.store.SetRunStatus(run.ID, store.RunRunning); err != nil {
			return store.Task{}, err
		}
	}
	return resumed, nil
}

// Abandon terminally cancels an interrupted task and stops any live turn.
func (s *Service) Abandon(id string) (store.Task, error) {
	task, err := s.Get(id)
	if err != nil {
		return store.Task{}, err
	}
	if task.State != store.StateInterrupted {
		return store.Task{}, fmt.Errorf("只有 interrupted 任务可以放弃")
	}
	s.mu.Lock()
	cancel, running := s.runs[id]
	s.mu.Unlock()
	if running {
		cancel()
	}
	return s.store.Transition(id, store.StateCancelled)
}

// ClearSession removes the PiG session file of a terminal task. The task row,
// events and audit trail are untouched.
func (s *Service) ClearSession(id string) (bool, error) {
	task, err := s.Get(id)
	if err != nil {
		return false, err
	}
	if !task.State.IsTerminal() {
		return false, fmt.Errorf("任务仍是 %s，不能清除会话；等它结束或先取消", task.State)
	}
	sessions, err := s.rt.ListSessions()
	if err != nil {
		return false, err
	}
	cleared := false
	for _, info := range sessions {
		if info.ID != task.SessionID && info.ID != task.ID {
			continue
		}
		if err := os.Remove(info.Path); err != nil && !os.IsNotExist(err) {
			return false, err
		}
		cleared = true
	}
	return cleared, nil
}

// AddDep records a DAG edge. The scheduler is the only component that acts on
// it; this method only validates and stores.
func (s *Service) AddDep(parentID, childID, kind string) error {
	return s.store.AddTaskDep(parentID, childID, kind, time.Now().UnixMilli())
}

// Schedule runs one deterministic admission / propagation pass.
func (s *Service) Schedule() (scheduler.Outcome, error) {
	return scheduler.New(s.store).Tick()
}

// GraphView is the DAG view of one task.
type GraphView struct {
	TaskID     string   `json:"task_id"`
	Admissible bool     `json:"admissible"`
	Parents    []string `json:"parents"`
	Children   []string `json:"children"`
}

// Graph returns a task's parents, children and admission state.
func (s *Service) Graph(id string) (GraphView, error) {
	parents, err := s.store.TaskParents(id)
	if err != nil {
		return GraphView{}, err
	}
	children, err := s.store.TaskChildren(id)
	if err != nil {
		return GraphView{}, err
	}
	admissible, err := scheduler.New(s.store).IsAdmissible(id)
	if err != nil {
		return GraphView{}, err
	}
	if parents == nil {
		parents = []string{}
	}
	if children == nil {
		children = []string{}
	}
	return GraphView{TaskID: id, Admissible: admissible, Parents: parents, Children: children}, nil
}

// RunContinuation starts the follow-up turn for a queued or idle task. The
// caller decides whether to stream it; the message itself is consumed by
// RunWithPrompt from the in-process queue.
func (s *Service) RunContinuation(ctx context.Context, id string) (store.Task, error) {
	return s.RunWithPrompt(ctx, id, "", nil)
}
