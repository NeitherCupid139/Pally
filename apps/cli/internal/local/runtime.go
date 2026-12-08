// Package local builds a headless local CLI runtime usable from a terminal.
// It shares the same store, state machine and gate as the local CLI service
// binary (ADR-0050): no business logic lives in the command layer.
package local

import (
	"context"
	"database/sql"
	"os"
	"path/filepath"

	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding"

	"pally/cli/internal/approval"
	"pally/cli/internal/policy"
	"pally/cli/internal/store"
	"pally/cli/internal/tasks"
)

// Backend is the terminal-facing bundle of business services.
type Backend struct {
	Store     *store.Store
	Tasks     *tasks.Service
	Policy    *policy.Engine
	Approvals *approval.Service
	svcs      *coding.AgentSessionServices
	rt        *coding.Runtime
}

// Options configures a headless local CLI.
type Options struct {
	DataDir  string
	WorkDir  string
	ModelID  string
	Offline  bool
	Contract string
	// Strict asks for every R1 action. The desktop client uses it because
	// Slack text is untrusted input; the terminal keeps the permissive local
	// baseline.
	Strict bool
}

// New opens a headless local CLI. Close must be called by the caller.
func New(opts Options) (*Backend, error) {
	if opts.DataDir == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return nil, err
		}
		opts.DataDir = filepath.Join(home, ".pally")
	}
	if opts.WorkDir == "" {
		opts.WorkDir, _ = os.Getwd()
	}
	if opts.ModelID == "" {
		opts.ModelID = "faux/faux-1"
	}
	if err := os.MkdirAll(opts.DataDir, 0o700); err != nil {
		return nil, err
	}
	if opts.Offline || opts.ModelID == "faux/faux-1" {
		opts.Offline = true
		coding.EnableTestFauxProvider()
	}
	svcs, err := coding.CreateAgentSessionServices(coding.CreateAgentSessionServicesOptions{
		CWD: opts.DataDir, AgentDir: filepath.Join(opts.DataDir, "agent"),
	})
	if err != nil {
		return nil, err
	}
	rt, err := coding.NewRuntime(coding.RuntimeOptions{Services: svcs})
	if err != nil {
		svcs.Close()
		return nil, err
	}
	model, err := buildModel(opts, svcs)
	if err != nil {
		rt.Close()
		svcs.Close()
		return nil, err
	}
	st, err := store.Open(filepath.Join(opts.DataDir, "pally.db"))
	if err != nil {
		rt.Close()
		svcs.Close()
		return nil, err
	}
	apDB, err := sql.Open("sqlite", "file:"+filepath.Join(opts.DataDir, "approvals.db"))
	if err != nil {
		st.Close()
		rt.Close()
		svcs.Close()
		return nil, err
	}
	ap, err := approval.New(apDB)
	if err != nil {
		apDB.Close()
		st.Close()
		rt.Close()
		svcs.Close()
		return nil, err
	}
	eng := policy.PermissiveLocal()
	if opts.Strict {
		eng = policy.NewEngine(nil)
	}
	eng.WorkDir = opts.WorkDir
	_, _ = ap.SweepExpired(policy.NowMS())
	svc := tasks.New(st, rt, model, eng, ap, opts.WorkDir)
	if err := svc.EnableTools(); err != nil {
		apDB.Close()
		st.Close()
		rt.Close()
		svcs.Close()
		return nil, err
	}
	return &Backend{Store: st, Tasks: svc, Policy: eng, Approvals: ap, svcs: svcs, rt: rt}, nil
}

func (b *Backend) Close() {
	_ = b.rt.Close()
	b.svcs.Close()
	_ = b.Store.Close()
}

func buildModel(opts Options, svcs *coding.AgentSessionServices) (*ai.Model, error) {
	if !opts.Offline && opts.ModelID != "faux/faux-1" {
		return coding.BuildModel(opts.ModelID, svcs)
	}
	provider := ai.NewFauxProvider(ai.FauxConfig{ProviderID: "pally-faux", Model: "faux-1"})
	step := ai.FauxFactoryStep(func(_ ai.TranscriptContext, _ ai.StreamOptions, _ *ai.FauxProviderState, _ *ai.Model) (ai.AssistantMessage, error) {
		return ai.AssistantMessage{
			Provider: "pally-faux", Model: "faux-1", StopReason: ai.StopReasonStop,
			Content: []ai.AssistantContentBlock{ai.TextContent{Text: "pally offline ok"}},
		}, nil
	})
	provider.SetResponses([]ai.FauxResponseStep{step})
	stream := func(ctx context.Context, _ *ai.Model, transcript ai.TranscriptContext, options ai.StreamOptions) (*ai.AssistantMessageEventStream, error) {
		provider.AppendResponses([]ai.FauxResponseStep{step})
		return provider.Stream(ctx, transcript, options)
	}
	if err := svcs.ModelRuntime().RegisterNativeProvider(&ai.ModelsProvider{
		ID: "pally-faux", Name: "Pally offline faux",
		GetModels: func() ([]*ai.Model, error) { return []*ai.Model{provider.GetModel()}, nil },
		Auth: ai.ProviderAuth{APIKey: &ai.APIKeyAuth{
			Resolve: func(context.Context, ai.APIKeyAuthInput) (*ai.AuthResult, error) {
				return &ai.AuthResult{Auth: ai.ModelAuth{APIKey: "offline"}}, nil
			},
		}},
		Stream: stream, StreamSimple: stream,
	}); err != nil {
		return nil, err
	}
	return coding.BuildModel("pally-faux/faux-1", svcs)
}
