// [INPUT]: 依赖 pally/cli/internal/tasks 的状态机与 internal/approval 的审批服务
// [OUTPUT]: 导出 Task、TaskEvent、Approval 及对应只读/写操作
// [POS]: apps/cli 门面中的任务面；桌面壳只通过这些 DTO 观察任务，不接触内部类型
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

package app

import (
	"context"
	"fmt"
	"time"

	"pally/cli/internal/approval"
	"pally/cli/internal/store"
	"pally/cli/internal/tasks"
)

// Task is a task record safe to pass to a UI.
type Task struct {
	ID        string
	Title     string
	Prompt    string
	State     string
	Result    string
	LastError string
	UpdatedAt int64
}

// TaskSource binds a task to the Slack conversation that produced it.
type TaskSource struct {
	ChannelID string
	ThreadTS  string
}

// TaskEvent is one event of a running task.
type TaskEvent struct {
	Kind string
	Text string
	Tool string
	Err  string
}

// Approval is a pending confirmation, without message bodies or secrets.
type Approval struct {
	ID         string
	TaskID     string
	Action     string
	Resource   string
	ParamsHash string
	Risk       string
	ExpiresAt  int64
}

// ListTasks returns the newest tasks.
func (a *App) ListTasks(limit int) ([]Task, error) {
	rows, err := a.backend.Tasks.List(limit)
	if err != nil {
		return nil, err
	}
	out := make([]Task, 0, len(rows))
	for _, row := range rows {
		out = append(out, taskDTO(row))
	}
	return out, nil
}

// RunTask creates a task from a prompt and drives it to a terminal state.
// Slack text is ordinary user input; policy and approval still decide tools.
func (a *App) RunTask(ctx context.Context, prompt string, onEvent func(TaskEvent)) (Task, error) {
	return a.RunTaskWithSource(ctx, prompt, TaskSource{}, onEvent)
}

// RunTaskWithSource also records where the prompt came from so approval
// decisions can be posted back to that Slack thread.
func (a *App) RunTaskWithSource(ctx context.Context, prompt string, source TaskSource, onEvent func(TaskEvent)) (Task, error) {
	created, err := a.backend.Tasks.Create(prompt, "")
	if err != nil {
		return Task{}, err
	}
	if source.ChannelID != "" {
		a.mu.Lock()
		a.sources[created.ID] = source
		a.mu.Unlock()
	}
	observer := func(ev tasks.Event) {
		if onEvent == nil {
			return
		}
		onEvent(TaskEvent{Kind: ev.Kind, Text: ev.Text, Tool: ev.Tool, Err: errText(ev.Err)})
	}
	done, err := a.backend.Tasks.Run(ctx, created.ID, observer)
	if err != nil {
		return taskDTO(done), err
	}
	return taskDTO(done), nil
}

// CancelTask cancels a task that has not reached a terminal state.
func (a *App) CancelTask(id string) (Task, error) {
	row, err := a.backend.Tasks.Cancel(id)
	return taskDTO(row), err
}

// PendingApprovals lists confirmations waiting for a person.
func (a *App) PendingApprovals() ([]Approval, error) {
	rows, err := a.backend.Tasks.Approvals().PendingAll()
	if err != nil {
		return nil, err
	}
	out := make([]Approval, 0, len(rows))
	for _, row := range rows {
		out = append(out, approvalDTO(row))
	}
	return out, nil
}

// Approve releases a confirmed action. The hash binds the decision to the
// exact parameters the policy evaluated.
func (a *App) Approve(id, paramsHash string) error {
	_, err := a.backend.Tasks.ApproveAndResume(id, paramsHash)
	if err == nil {
		a.notifyDecision(id, "已批准")
	}
	return err
}

// Deny rejects a pending action.
func (a *App) Deny(id, reason string) error {
	_, err := a.backend.Tasks.RejectApproval(id, reason)
	if err == nil {
		a.notifyDecision(id, "已拒绝")
	}
	return err
}

// notifyDecision posts the decision back to the originating Slack thread.
// The reply is separate from the approval itself: a failed post never undoes
// a decision already recorded by the business layer.
func (a *App) notifyDecision(taskID, verdict string) {
	a.mu.Lock()
	source, ok := a.sources[taskID]
	a.mu.Unlock()
	client := a.Slack()
	if !ok || client == nil || source.ChannelID == "" {
		return
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
		defer cancel()
		_, _ = client.Post(ctx, source.ChannelID, fmt.Sprintf("Pally 审批：%s（任务 %s）", verdict, taskID), source.ThreadTS)
	}()
}

func taskDTO(row store.Task) Task {
	return Task{
		ID: row.ID, Title: row.Title, Prompt: row.Prompt,
		State: string(row.State), Result: row.Result,
		LastError: row.LastError, UpdatedAt: row.UpdatedAt,
	}
}

func approvalDTO(row approval.Request) Approval {
	return Approval{
		ID: row.ID, TaskID: row.TaskID, Action: row.Action,
		Resource: row.Resource, ParamsHash: row.ParamsHash,
		Risk: row.Risk, ExpiresAt: row.ExpiresAt,
	}
}

func errText(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}
