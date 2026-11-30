package tasks

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/MichaelKinsy/PiG/ai"

	"pally/backend/internal/policy"
	"pally/backend/internal/store"
)

// TestRunWithToolCallEndToEnd drives a full run whose faux model asks for the
// write tool: the gate grades it, the ledger books it, the file lands, and
// the audit trail holds tool_started / tool_finished plus the idempotency
// row. This is the Rust backend's e2e_task loop-path shape, on PiG.
func TestRunWithToolCallEndToEnd(t *testing.T) {
	svc := newService(t)
	svc.policy.WorkDir = svc.workDir
	// write is R2: the default stance asks per call. This test proves the
	// execution path, so it runs the allow-all stance (R2 auto with audit);
	// the approval wait itself is covered by the gate's tests.
	svc.policy.SetApprovalMode(policy.ModeAllowAll)
	if err := svc.EnableTools(); err != nil {
		t.Fatalf("enable tools: %v", err)
	}
	dir := svc.workDir
	target := filepath.Join(dir, "hello.txt")

	// Step 1: the model asks to write the file; step 2: it answers. Each
	// FauxResponseStep is popped per request, so one step per round.
	fauxStep1 := ai.FauxFactoryStep(
		func(_ ai.TranscriptContext, _ ai.StreamOptions, _ *ai.FauxProviderState, _ *ai.Model) (ai.AssistantMessage, error) {
			return ai.FauxAssistantMessage(
				ai.FauxToolCall("write", map[string]any{
					"path":    target,
					"content": "written through the gate",
				}, nil),
				ai.FauxAssistantMessageOptions{StopReason: string(ai.StopReasonToolUse)},
			), nil
		},
	)
	fauxStep2 := ai.FauxFactoryStep(
		func(_ ai.TranscriptContext, _ ai.StreamOptions, _ *ai.FauxProviderState, _ *ai.Model) (ai.AssistantMessage, error) {
			return ai.AssistantMessage{
				Provider:   "pally-faux",
				Model:      "faux-1",
				StopReason: ai.StopReasonStop,
				Content:    []ai.AssistantContentBlock{ai.TextContent{Text: "done"}},
			}, nil
		},
	)
	svc.fauxHandle.SetResponses([]ai.FauxResponseStep{fauxStep1})
	fauxStream := func(ctx context.Context, _ *ai.Model, transcript ai.TranscriptContext, options ai.StreamOptions) (*ai.AssistantMessageEventStream, error) {
		// The scripted provider pops one step per call: queue the next round
		// before every request.
		svc.fauxHandle.AppendResponses([]ai.FauxResponseStep{fauxStep2})
		return svc.fauxHandle.Stream(ctx, transcript, options)
	}
	svc.replaceStream(fauxStream)

	task, err := svc.Create("write the file", "")
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	done, runErr := svc.Run(context.Background(), task.ID, nil)
	if runErr != nil {
		t.Fatalf("run: %v", runErr)
	}
	if done.State != store.StateSucceeded {
		t.Fatalf("task state = %s, want succeeded", done.State)
	}
	body, err := os.ReadFile(target)
	if err != nil {
		t.Fatalf("read written file: %v", err)
	}
	if string(body) != "written through the gate" {
		t.Fatalf("file body = %q", string(body))
	}

	// The audit trail: policy_evaluated, tool_started, tool_finished.
	evs, err := svc.store.Events(task.ID, 0, 0)
	if err != nil {
		t.Fatalf("events: %v", err)
	}
	kinds := map[string]int{}
	for _, ev := range evs {
		kinds[ev.Kind]++
	}
	for _, kind := range []string{store.KindPolicyEvaluated, store.KindToolStarted, store.KindToolFinished, store.KindStateChanged} {
		if kinds[kind] == 0 {
			t.Fatalf("audit missing %s (kinds: %v)", kind, kinds)
		}
	}
}

// TestRunToolDeniedByPolicy proves the fs boundary denies outside paths
// outright: the file never lands and the tool result the model sees is the
// refusal.
func TestRunToolDeniedByPolicy(t *testing.T) {
	svc := newService(t)
	svc.policy.WorkDir = svc.workDir
	if err := svc.EnableTools(); err != nil {
		t.Fatalf("enable tools: %v", err)
	}
	outside := filepath.Join(filepath.Dir(svc.workDir), "outside.txt")

	fauxStep1 := ai.FauxFactoryStep(
		func(_ ai.TranscriptContext, _ ai.StreamOptions, _ *ai.FauxProviderState, _ *ai.Model) (ai.AssistantMessage, error) {
			return ai.FauxAssistantMessage(
				ai.FauxToolCall("write", map[string]any{
					"path":    outside,
					"content": "should never land",
				}, nil),
				ai.FauxAssistantMessageOptions{StopReason: string(ai.StopReasonToolUse)},
			), nil
		},
	)
	fauxStep2 := ai.FauxFactoryStep(
		func(_ ai.TranscriptContext, _ ai.StreamOptions, _ *ai.FauxProviderState, _ *ai.Model) (ai.AssistantMessage, error) {
			return ai.AssistantMessage{
				Provider:   "pally-faux",
				Model:      "faux-1",
				StopReason: ai.StopReasonStop,
				Content:    []ai.AssistantContentBlock{ai.TextContent{Text: "understood"}},
			}, nil
		},
	)
	svc.fauxHandle.SetResponses([]ai.FauxResponseStep{fauxStep1})
	svc.replaceStream(func(ctx context.Context, _ *ai.Model, transcript ai.TranscriptContext, options ai.StreamOptions) (*ai.AssistantMessageEventStream, error) {
		svc.fauxHandle.AppendResponses([]ai.FauxResponseStep{fauxStep2})
		return svc.fauxHandle.Stream(ctx, transcript, options)
	})

	task, _ := svc.Create("escape the work dir", "")
	done, runErr := svc.Run(context.Background(), task.ID, nil)
	if runErr != nil {
		t.Fatalf("run: %v", runErr)
	}
	if done.State != store.StateSucceeded {
		t.Fatalf("task state = %s, want succeeded (the model handles the refusal)", done.State)
	}
	if _, err := os.Stat(outside); !os.IsNotExist(err) {
		t.Fatal("denied write must not land")
	}
	// The refusal is on the audit trail as a policy_evaluated, not a
	// tool_started: nothing was dispatched.
	evs, _ := svc.store.Events(task.ID, 0, 0)
	for _, ev := range evs {
		if ev.Kind == store.KindToolStarted && strings.Contains(string(ev.Payload), "write") {
			t.Fatal("a denied call must not book a dispatch")
		}
	}
}
