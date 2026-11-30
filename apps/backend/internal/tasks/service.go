// Package tasks binds the storage's task rows to PiG sessions and drives the
// state machine around a run.
//
// The rules kept from the Rust backend (PRD §4.4, ARCHITECTURE §3.3):
//
//   - A run starts queued → running, ends in a terminal state.
//   - A failed model call ends the task failed; it is not a silent success.
//   - Every state change is recorded as an event; the task's seq mirrors it.
//   - The task row's session id names the PiG session that carries the
//     conversation, so a resumed task continues the same conversation.
package tasks

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding"

	"pally/backend/internal/approval"
	"pally/backend/internal/gate"
	"pally/backend/internal/kit"
	"pally/backend/internal/mcpruntime"
	"pally/backend/internal/policy"
	"pally/backend/internal/store"
	"pally/backend/internal/tools"
)

// ErrBusy says the task is already running.
var ErrBusy = errors.New("任务正在运行")

// ErrNotFound says the task id is unknown.
var ErrNotFound = errors.New("任务不存在")

// Service runs tasks: it owns the store and the PiG runtime.
type Service struct {
	store     *store.Store
	rt        *coding.Runtime
	model     *ai.Model
	policy    *policy.Engine
	approvals *approval.Service
	workDir   string

	mu           sync.Mutex
	runs         map[string]context.CancelFunc
	queued       map[string][]string
	toolsEnabled bool
	toolSet      *tools.Registry
	asks         *kit.AskHub
	mcp          *mcpruntime.Manager
	streamHook   func(func(context.Context, *ai.Model, ai.TranscriptContext, ai.StreamOptions) (*ai.AssistantMessageEventStream, error))

	// fauxHandle is the test scripting surface; nil in production.
	fauxHandle *ai.FauxProviderHandle
}

// replaceStream swaps the provider's stream function; the package's tests
// script model turns with it (the faux provider pops one scripted step per
// request). Production leaves the hook nil and this is a no-op.
func (s *Service) replaceStream(stream func(ctx context.Context, model *ai.Model, transcript ai.TranscriptContext, options ai.StreamOptions) (*ai.AssistantMessageEventStream, error)) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if hook := s.streamHook; hook != nil {
		hook(stream)
	}
}

// setStreamHook installs the test-only stream swap; used by the fixture.
func (s *Service) setStreamHook(hook func(func(context.Context, *ai.Model, ai.TranscriptContext, ai.StreamOptions) (*ai.AssistantMessageEventStream, error))) {
	s.streamHook = hook
}

// New builds a task service. The model is the one the runtime resolved at
// startup; a task's own model profile arrives with the model gateway. The
// policy engine and the approval service back the tool gate; until tools are
// enabled, sessions still run with none.
func New(st *store.Store, rt *coding.Runtime, model *ai.Model, eng *policy.Engine, ap *approval.Service, workDir string) *Service {
	return &Service{
		store:     st,
		rt:        rt,
		model:     model,
		policy:    eng,
		approvals: ap,
		workDir:   workDir,
		runs:      make(map[string]context.CancelFunc),
		queued:    make(map[string][]string),
		asks:      kit.NewAskHub(),
	}
}

// ToolsEnabled reports whether the sessions of this service carry tools.
func (s *Service) ToolsEnabled() bool { return s.toolsEnabled }

// EnableTools turns the toolset on for sessions created afterwards. The gate
// runs first: every call is graded, audited and, when the policy says so,
// stopped for a person's approval. The ledger books every admitted call:
// run/step rows, the idempotency key and the tool_started/tool_finished
// audit events.
func (s *Service) EnableTools() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.toolsEnabled {
		return nil
	}
	registry, err := tools.NewRegistry(s.workDir, s.store)
	if err != nil {
		return fmt.Errorf("assemble tools: %w", err)
	}
	if s.mcp != nil {
		registry.Add(s.mcp.Tools()...)
	}
	s.toolSet = registry
	s.toolsEnabled = true
	return nil
}

// SetMCP installs the MCP runtime before EnableTools so external tools are
// mounted through the same registry, gate and ledger as built-ins.
func (s *Service) SetMCP(m *mcpruntime.Manager) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.mcp = m
}

// MCP exposes the runtime for the mcp.test bridge command.
func (s *Service) MCP() *mcpruntime.Manager { return s.mcp }

// Store exposes the storage for reads the API layer does directly.
func (s *Service) Store() *store.Store { return s.store }

// Policy exposes the engine for the contract's pure policy preview.
func (s *Service) Policy() *policy.Engine { return s.policy }

// Asks exposes the question hub for the contract's ask endpoints.
func (s *Service) Asks() *kit.AskHub { return s.asks }

// Approvals exposes the service for the contract's approval endpoints.
func (s *Service) Approvals() *approval.Service { return s.approvals }

// Create stores a new task. The title defaults to the prompt's first 40
// characters, the same rule the Rust backend uses.
func (s *Service) Create(prompt string, title string) (store.Task, error) {
	if strings.TrimSpace(prompt) == "" {
		return store.Task{}, errors.New("prompt 不能为空")
	}
	if title == "" {
		runes := []rune(prompt)
		if len(runes) > 40 {
			runes = runes[:40]
		}
		title = string(runes)
		if title == "" {
			title = "未命名任务"
		}
	}
	return s.store.InsertTask(store.Task{
		ID:     store.NewID(),
		Title:  title,
		Prompt: prompt,
		State:  store.StateQueued,
	})
}

// Get reads one task.
func (s *Service) Get(id string) (store.Task, error) {
	task, err := s.store.GetTask(id)
	if err != nil {
		return store.Task{}, err
	}
	if task.ID == "" {
		return store.Task{}, ErrNotFound
	}
	return task, nil
}

// List returns the tasks newest first.
func (s *Service) List(limit int) ([]store.Task, error) {
	return s.store.ListTasks(limit)
}

// Events returns a task's event log.
func (s *Service) Events(id string, after int64, limit int) ([]store.Event, error) {
	return s.store.Events(id, after, limit)
}

// Cancel stops a running task and moves it to cancelled.
func (s *Service) Cancel(id string) (store.Task, error) {
	task, err := s.Get(id)
	if err != nil {
		return store.Task{}, err
	}
	s.mu.Lock()
	cancel, running := s.runs[id]
	s.mu.Unlock()
	if running {
		cancel()
	}
	if task.State.IsTerminal() {
		return task, nil
	}
	return s.store.Transition(id, store.StateCancelled)
}

// Observer receives the events of a run, in order.
type Observer func(Event)

// Event is what an observer sees.
type Event struct {
	Kind string
	Text string
	// Tool is the tool name for tool events.
	Tool string
	// Err carries the failure reason when the run failed.
	Err error
}

// Run executes a task's prompt through PiG and moves the task through the
// state machine. It returns the task as it ended.
//
// The state machine is driven here, not by the model: queued → running →
// succeeded / failed / cancelled.
func (s *Service) Run(ctx context.Context, id string, observer Observer) (store.Task, error) {
	return s.RunWithPrompt(ctx, id, "", observer)
}

// RunWithPrompt runs one turn with an explicit prompt. An empty prompt uses
// the task's stored one; a continue call supplies the newest user message.
func (s *Service) RunWithPrompt(ctx context.Context, id string, promptOverride string, observer Observer) (store.Task, error) {
	task, err := s.Get(id)
	if err != nil {
		return store.Task{}, err
	}
	if task.State.IsTerminal() {
		return task, fmt.Errorf("任务已处于终态（%s），不再运行", task.State)
	}

	s.mu.Lock()
	if _, running := s.runs[id]; running {
		s.mu.Unlock()
		return store.Task{}, ErrBusy
	}
	runCtx, cancel := context.WithCancel(ctx)
	s.runs[id] = cancel
	s.mu.Unlock()
	defer func() {
		cancel()
		s.mu.Lock()
		delete(s.runs, id)
		s.mu.Unlock()
	}()

	// The task's session id names the PiG session; a task without one gets
	// a fresh session now, so a resumed task keeps its conversation.
	sessionID := task.SessionID
	if sessionID == "" {
		sessionID = store.NewID()
	}
	// The durable run: the bookkeeping span every tool step of this run
	// books against (the Rust backend's begin_run).
	run, err := s.store.BeginRun(id)
	if err != nil {
		return store.Task{}, err
	}
	if run.Status != string(store.RunRunning) {
		// A run parked on an uncertain result or a pending approval resumes
		// only through those paths, not through a new Send.
		return store.Task{}, fmt.Errorf("Run 正在等待用户处理（%s）；不能开始新的执行", run.Status)
	}
	if _, err := s.store.Transition(id, store.StateRunning); err != nil {
		return store.Task{}, err
	}
	task, err = s.store.GetTask(id)
	if err != nil {
		return store.Task{}, err
	}

	session, err := s.openSessionForRun(id, sessionID, run.ID)
	if err != nil {
		return s.failTask(id, err)
	}
	defer session.Close()
	// The session id is pinned on the task row, so a later run of the same
	// task continues this conversation.
	if session.ID() != "" {
		if err := s.store.SetSessionID(id, session.ID()); err != nil {
			return store.Task{}, err
		}
	}

	events := session.Events()
	// Two channels: stopRead tells the reader to end, readerStopped says it
	// did. One channel cannot be both — the reader would wait on the close it
	// performs itself, and the run would never finish.
	stopRead := make(chan struct{})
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
						notify(observer, Event{Kind: "delta", Text: delta.Delta})
					}
				case agent.ToolExecutionStartEvent:
					notify(observer, Event{Kind: "tool_start", Tool: value.ToolName})
				case agent.ToolExecutionEndEvent:
					kind := "tool_end"
					if value.IsError {
						kind = "tool_error"
					}
					notify(observer, Event{Kind: kind, Tool: value.ToolName})
				}
			case <-stopRead:
				return
			}
		}
	}()

	prompt := task.Prompt
	if strings.TrimSpace(promptOverride) != "" {
		prompt = promptOverride
	}
	// Messages queued by continue_task are consumed at the start of the next
	// turn, in arrival order. They never bypass the task's state machine.
	s.mu.Lock()
	queued := s.queued[id]
	delete(s.queued, id)
	s.mu.Unlock()
	for _, message := range queued {
		prompt += "\n\n" + message
	}
	messages, sendErr := session.Send(runCtx, prompt)
	session.DiscardEvents()
	close(stopRead)
	<-readerStopped

	if sendErr != nil {
		return s.failTask(id, sendErr)
	}
	// A model failure is not a Send error in PiG: the last assistant message
	// carries the reason.
	var last *agent.AssistantMessage
	for i := len(messages) - 1; i >= 0; i-- {
		if messages[i].Assistant != nil {
			last = messages[i].Assistant
			break
		}
	}
	if last != nil && last.StopReason == ai.StopReasonError {
		return s.failTask(id, fmt.Errorf("模型调用失败：%s", last.ErrorMessage))
	}

	// Token accounting: numbers only, never prompt or reply text (NFR-PRIV-1).
	if last != nil && last.Usage != nil {
		u := last.Usage
		_ = s.store.InsertUsage(store.UsageRecord{
			TaskID:       id,
			Provider:     last.Provider,
			Model:        last.ModelID,
			InputTokens:  int64(u.Input),
			OutputTokens: int64(u.Output),
			CacheRead:    int64(u.CacheRead),
			CacheWrite:   int64(u.CacheWrite),
			TotalTokens:  int64(u.TotalTokens),
			CostUSD:      u.Cost.Total,
		})
	}

	reply := assistantText(messages)
	if err := s.store.SetResult(id, reply); err != nil {
		return store.Task{}, err
	}
	// The event log holds a preview, never the body.
	if err := s.store.AppendAgentMessage(id, "assistant", preview(reply, 200)); err != nil {
		return store.Task{}, err
	}
	done, err := s.store.Transition(id, store.StateSucceeded)
	if err != nil {
		return store.Task{}, err
	}
	notify(observer, Event{Kind: "done"})
	return done, nil
}

// failTask records the failure and moves the task to failed.
func (s *Service) failTask(id string, cause error) (store.Task, error) {
	_ = s.store.SetError(id, cause.Error())
	_ = s.store.AppendNote(id, "运行失败："+cause.Error())
	task, err := s.store.Transition(id, store.StateFailed)
	if err != nil {
		return store.Task{}, err
	}
	return task, cause
}

// openSession resumes the session with this id when it exists, and creates it
// otherwise. The id is the task's, so the conversation follows the task.
// With tools enabled the session gets the policy gate: every tool call is
// graded, audited and, when needed, held for a person's approval.
// openSessionForRun opens the session of one run: tools wrapped by that
// run's ledger, the gate on BeforeToolCall.
func (s *Service) openSessionForRun(taskID, sessionID, runID string) (*coding.Session, error) {
	s.mu.Lock()
	enabled := s.toolsEnabled
	registry := s.toolSet
	s.mu.Unlock()
	opts := coding.SessionStartOptions{
		Model:              s.model,
		SystemPrompt:       "You are Pally, a concise local assistant.",
		SkipExtensionTools: true,
	}
	if !enabled || registry == nil {
		opts.NoTools = "all"
	} else {
		// Tools are on: PiG's built-in set is replaced by Pally's registry —
		// every tool wrapped by this run's ledger so no execution skips the
		// bookkeeping — and the gate sits on BeforeToolCall, ahead of every
		// Execute.
		ledger := tools.NewLedger(s.store, taskID, runID)
		wrapped, err := registry.WrapAll(ledger)
		if err != nil {
			return nil, err
		}
		// Pally Kit tools ride the same gate + ledger as the file tools.
		for _, tool := range kit.Tools(s.store, taskID, s.asks) {
			wrapped = append(wrapped, ledger.Wrap(tool))
		}
		opts.SkipBuiltinTools = true
		opts.ExtraTools = wrapped
		opts.BeforeToolCall = []agent.BeforeToolCallHook{s.gateFor(taskID).Hook()}
	}
	if session, err := s.rt.Resume(sessionID, opts); err == nil {
		return session, nil
	}
	opts.SessionID = sessionID
	return s.rt.New(opts)
}

// gateFor builds the admission gate of one run.
func (s *Service) gateFor(taskID string) *gate.Gate {
	return gate.New(s.policy, s.approvals, s.store, taskID,
		func(req approval.Request) {
			// The task now waits for a person; the run continues in flight.
			_, _ = s.store.Transition(taskID, store.StateWaitingApproval)
		},
		nil,
	)
}

// ApproveAndResume records the approval and, when its task waits for a
// person, moves it back to running so the in-flight wait resumes (the Rust
// backend's approve_and_resume). A non-approved verdict never resumes: the
// task would be running with nothing executable.
func (s *Service) ApproveAndResume(id, paramsHash string) (approval.Request, error) {
	decided, err := s.approvals.ApproveWithHash(id, paramsHash, policy.NowMS())
	if err != nil {
		return approval.Request{}, err
	}
	if decided.Status != approval.StatusApproved {
		return decided, nil
	}
	if task, err := s.store.GetTask(decided.TaskID); err == nil && task.ID != "" && task.State == store.StateWaitingApproval {
		_, _ = s.store.Transition(task.ID, store.StateRunning)
	}
	return decided, nil
}

// RejectApproval denies the request and, when its task waits for a person,
// ends it rejected — a denial is final, the run does not continue — and
// stops the in-flight wait (the Rust backend's reject_approval).
func (s *Service) RejectApproval(id, reason string) (approval.Request, error) {
	decided, err := s.approvals.Deny(id, reason, policy.NowMS())
	if err != nil {
		return approval.Request{}, err
	}
	task, err := s.store.GetTask(decided.TaskID)
	if err != nil || task.ID == "" || task.State != store.StateWaitingApproval {
		return decided, nil
	}
	if _, err := s.store.Transition(task.ID, store.StateRejected); err != nil {
		return decided, nil
	}
	s.mu.Lock()
	cancel, running := s.runs[task.ID]
	s.mu.Unlock()
	if running {
		cancel()
	}
	return decided, nil
}

func notify(observer Observer, ev Event) {
	if observer != nil {
		observer(ev)
	}
}

func assistantText(messages []agent.AgentMessage) string {
	var b strings.Builder
	for i := len(messages) - 1; i >= 0; i-- {
		msg := messages[i]
		if msg.Assistant == nil {
			continue
		}
		for _, c := range msg.Assistant.Content {
			if t, ok := c.(ai.TextContent); ok {
				b.WriteString(t.Text)
			}
		}
		break
	}
	return b.String()
}

func preview(text string, limit int) string {
	runes := []rune(text)
	if len(runes) <= limit {
		return text
	}
	return string(runes[:limit]) + "…"
}
