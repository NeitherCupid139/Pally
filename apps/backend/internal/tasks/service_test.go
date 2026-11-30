package tasks

import (
	"context"
	"database/sql"
	"path/filepath"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding"

	"pally/backend/internal/approval"
	"pally/backend/internal/policy"
	"pally/backend/internal/store"
)

// newService builds a service over a deterministic offline provider, the same
// way the backend's offline mode does.
func newService(t *testing.T) *Service {
	t.Helper()
	dir := t.TempDir()
	coding.EnableTestFauxProvider()
	svcs, err := coding.CreateAgentSessionServices(coding.CreateAgentSessionServicesOptions{
		CWD:      dir,
		AgentDir: filepath.Join(dir, "agent"),
	})
	if err != nil {
		t.Fatalf("services: %v", err)
	}
	t.Cleanup(func() { svcs.Close() })
	rt, err := coding.NewRuntime(coding.RuntimeOptions{Services: svcs})
	if err != nil {
		t.Fatalf("runtime: %v", err)
	}
	t.Cleanup(func() { _ = rt.Close() })

	faux := ai.NewFauxProvider(ai.FauxConfig{ProviderID: "pally-faux", Model: "faux-1"})
	faux.SetResponses([]ai.FauxResponseStep{ai.FauxFactoryStep(
		func(_ ai.TranscriptContext, _ ai.StreamOptions, _ *ai.FauxProviderState, _ *ai.Model) (ai.AssistantMessage, error) {
			return ai.AssistantMessage{
				Provider:   "pally-faux",
				Model:      "faux-1",
				StopReason: ai.StopReasonStop,
				Content:    []ai.AssistantContentBlock{ai.TextContent{Text: "ok"}},
			}, nil
		},
	)})
	model := faux.GetModel()
	// The faux provider pops one scripted step per call, so a fresh step is
	// queued before every request.
	fauxStream := func(ctx context.Context, _ *ai.Model, transcript ai.TranscriptContext, options ai.StreamOptions) (*ai.AssistantMessageEventStream, error) {
		faux.AppendResponses([]ai.FauxResponseStep{ai.FauxFactoryStep(
			func(_ ai.TranscriptContext, _ ai.StreamOptions, _ *ai.FauxProviderState, _ *ai.Model) (ai.AssistantMessage, error) {
				return ai.AssistantMessage{
					Provider:   "pally-faux",
					Model:      "faux-1",
					StopReason: ai.StopReasonStop,
					Content:    []ai.AssistantContentBlock{ai.TextContent{Text: "ok"}},
				}, nil
			},
		)})
		return faux.Stream(ctx, transcript, options)
	}
	provider := &ai.ModelsProvider{
		ID:        "pally-faux",
		Name:      "Pally offline faux",
		GetModels: func() ([]*ai.Model, error) { return []*ai.Model{model}, nil },
		Auth: ai.ProviderAuth{APIKey: &ai.APIKeyAuth{
			Resolve: func(context.Context, ai.APIKeyAuthInput) (*ai.AuthResult, error) {
				return &ai.AuthResult{Auth: ai.ModelAuth{APIKey: "offline"}}, nil
			},
		}},
		Stream:       fauxStream,
		StreamSimple: fauxStream,
	}
	if err := svcs.ModelRuntime().RegisterNativeProvider(provider); err != nil {
		t.Fatalf("register provider: %v", err)
	}
	resolved, err := coding.BuildModel("pally-faux/faux-1", svcs)
	if err != nil {
		t.Fatalf("build model: %v", err)
	}
	st, err := store.Open(filepath.Join(dir, "pally.db"))
	if err != nil {
		t.Fatalf("store: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	db, err := sql.Open("sqlite", "file:"+filepath.Join(dir, "approvals.db"))
	if err != nil {
		t.Fatalf("approvals db: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	ap, err := approval.New(db)
	if err != nil {
		t.Fatalf("approvals: %v", err)
	}
	engine := policy.PermissiveLocal()
	engine.WorkDir = dir
	svc := New(st, rt, resolved, engine, ap, dir)
	// Test scripting: the faux handle for queuing steps and the hook that
	// swaps the provider's stream function.
	svc.setStreamHook(func(next func(context.Context, *ai.Model, ai.TranscriptContext, ai.StreamOptions) (*ai.AssistantMessageEventStream, error)) {
		provider.Stream = next
		provider.StreamSimple = next
	})
	svc.fauxHandle = faux
	return svc
}

func TestCreateTaskDefaultsTitleToPrompt(t *testing.T) {
	svc := newService(t)
	task, err := svc.Create("帮我查一下今天的日程", "")
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	if task.Title != "帮我查一下今天的日程" {
		t.Fatalf("title = %q, want the prompt", task.Title)
	}
	if task.State != store.StateQueued {
		t.Fatalf("state = %q, want queued", task.State)
	}
}

func TestCreateTaskRejectsEmptyPrompt(t *testing.T) {
	svc := newService(t)
	if _, err := svc.Create("   ", ""); err == nil {
		t.Fatal("an empty prompt must be rejected")
	}
}

func TestRunDrivesStateMachineAndRecordsEvents(t *testing.T) {
	svc := newService(t)
	task, err := svc.Create("跑一下", "")
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	var kinds []string
	done, err := svc.Run(context.Background(), task.ID, func(ev Event) {
		kinds = append(kinds, ev.Kind)
	})
	if err != nil {
		t.Fatalf("Run: %v", err)
	}
	if done.State != store.StateSucceeded {
		t.Fatalf("state = %q, want succeeded", done.State)
	}
	if done.Result == "" {
		t.Fatal("result must be written")
	}
	if done.SessionID == "" {
		t.Fatal("session id must be pinned on the task")
	}
	events, err := svc.Events(task.ID, 0, 0)
	if err != nil {
		t.Fatalf("Events: %v", err)
	}
	want := []string{store.KindTaskCreated, store.KindStateChanged, store.KindAgentMessage, store.KindStateChanged}
	if len(events) != len(want) {
		t.Fatalf("events = %d, want %d (%v)", len(events), len(want), kinds)
	}
	for i, kind := range want {
		if events[i].Kind != kind {
			t.Fatalf("event %d kind = %q, want %q", i, events[i].Kind, kind)
		}
	}
	// The task's seq mirrors the newest event.
	stored, err := svc.Get(task.ID)
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if stored.Seq != int64(len(events)) {
		t.Fatalf("seq = %d, want %d", stored.Seq, len(events))
	}
}

func TestRunRefusesATerminalTask(t *testing.T) {
	svc := newService(t)
	task, _ := svc.Create("跑一下", "")
	if _, err := svc.Run(context.Background(), task.ID, nil); err != nil {
		t.Fatalf("Run: %v", err)
	}
	if _, err := svc.Run(context.Background(), task.ID, nil); err == nil {
		t.Fatal("running a finished task must be refused")
	}
}

func TestCancelMovesAQueuedTaskToCancelled(t *testing.T) {
	svc := newService(t)
	task, _ := svc.Create("排队中的", "")
	cancelled, err := svc.Cancel(task.ID)
	if err != nil {
		t.Fatalf("Cancel: %v", err)
	}
	if cancelled.State != store.StateCancelled {
		t.Fatalf("state = %q, want cancelled", cancelled.State)
	}
	events, _ := svc.Events(task.ID, 0, 0)
	if len(events) != 2 || events[1].Kind != store.KindStateChanged {
		t.Fatalf("events = %v, want created + one change", events)
	}
}
