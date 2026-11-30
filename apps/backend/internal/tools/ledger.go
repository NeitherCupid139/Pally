// Package tools assembles the toolset and the audited execution path.
//
// Division of labor (ADR-0050; the Rust backend's tools/mod.rs + loop ToolBridge):
//
//   - The tool bodies are PiG's: the file tools come straight from
//     coding.Create*ToolDefinition, so there is nothing to re-implement.
//     bash is Pally's own thin shell (the policy gate's necessity exception).
//   - The admission gate is internal/gate on PiG's BeforeToolCall hook:
//     grade → audit → allow / deny / hold for a person.
//   - The bookkeeping (Ledger) wraps every tool's Execute the way the Rust
//     backend's ToolBridge wraps every runner: run/step rows, the
//     run:{run_id}:step:{hash} idempotency key, tool_started/tool_finished
//     audit events, cached-result replay and the uncertain-result stop.
//
// PiG v0.9.0's Runtime path exposes no AfterToolCall, so — exactly like the
// Rust loop — the ledger wraps the tool itself and no execution skips it.
package tools

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"

	"pally/backend/internal/gate"
	"pally/backend/internal/policy"
	"pally/backend/internal/store"
)

// Ledger executes tool calls with durable bookkeeping. It is the single
// path a tool call takes after the gate admits it.
type Ledger struct {
	store  *store.Store
	taskID string
	// runID is pinned by the run that opened the session; every step of this
	// run books against it.
	runID string
}

// NewLedger builds the ledger of one run.
func NewLedger(st *store.Store, taskID, runID string) *Ledger {
	return &Ledger{store: st, taskID: taskID, runID: runID}
}

// RunID reports the run the ledger books against.
func (l *Ledger) RunID() string { return l.runID }

// Wrap puts the ledger around a tool: the returned tool executes through
// PrepareRunStep → tool_started → dispatch → idempotent_record →
// tool_finished. Nothing else may execute a tool call.
func (l *Ledger) Wrap(inner agent.AgentTool) agent.AgentTool {
	return &ledgerTool{inner: inner, ledger: l}
}

type ledgerTool struct {
	inner  agent.AgentTool
	ledger *Ledger
}

func (t *ledgerTool) Name() string                           { return t.inner.Name() }
func (t *ledgerTool) Label() string                          { return t.inner.Label() }
func (t *ledgerTool) Schema() ai.ToolSchema                  { return t.inner.Schema() }
func (t *ledgerTool) ExecutionMode() agent.ToolExecutionMode { return t.inner.ExecutionMode() }

// Execute is the audited path. An error result is reported to the model as a
// failed tool result (IsError), never silently swallowed.
func (t *ledgerTool) Execute(ctx context.Context, callID string, rawArgs json.RawMessage, onUpdate agent.ToolUpdateCallback) (agent.AgentToolResult, error) {
	toolName := t.inner.Name()
	params := map[string]any{}
	if len(rawArgs) > 0 {
		if err := json.Unmarshal(rawArgs, &params); err != nil {
			// A malformed payload is not a bookkeeping question; the tool's own
			// schema validation answers it. It still books a step.
			params = map[string]any{"__raw": string(rawArgs)}
		}
	}
	// The stable logical step: the model's call id is not stable across
	// retries, so the identity is the Rust ToolBridge's — tool name plus the
	// parameters hash. The same call replayed books to the same step.
	action := policy.NewAction(gate.ActionFor(toolName), gate.ResourceFor(toolName, params), params)
	logical := toolName + "-" + shortHash(action.ParametersHash())

	text, isError, err := t.ledger.executeAudited(ctx, t.inner, callID, logical, action, rawArgs, onUpdate)
	if err != nil {
		return agent.AgentToolResult{}, err
	}
	return agent.AgentToolResult{
		Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}},
		IsError: isError,
	}, nil
}

// executeAudited is run_audited from the Rust backend: idempotency lookup →
// step row → tool_started → dispatch → idempotent_record → tool_finished. A
// failed non-retryable write with an unknown outcome goes uncertain and parks
// the run; a replay never re-sends side effects.
func (l *Ledger) executeAudited(
	ctx context.Context,
	inner agent.AgentTool,
	callID, logical string,
	action policy.Action,
	rawArgs json.RawMessage,
	onUpdate agent.ToolUpdateCallback,
) (string, bool, error) {
	toolName := inner.Name()
	actionType := string(ActionTypeFor(toolName))
	paramsHash := action.ParametersHash()

	step, err := l.store.PrepareRunStep(l.runID, logical, toolName, actionType, paramsHash)
	if err != nil {
		return "", false, err
	}
	key := step.IdempotencyKey

	// A completed step never re-dispatches. The confirmed idempotency result
	// replays; only a human-confirmed step without one gets a fixed notice,
	// never fabricated tool output.
	if store.StepState(step.Status) == store.StepCompleted {
		if cached, ok, _ := l.store.IdempotentLookup(key); ok {
			return l.finishCached(toolName, key, cached)
		}
		return l.finishCached(toolName, key, "该步骤已确认完成，未重放副作用；如需结果请人工核对")
	}
	if cached, ok, err := l.store.IdempotentLookup(key); err != nil {
		return "", false, err
	} else if ok {
		// A cached success is explicit completion evidence after a crash.
		if err := l.store.CompleteRunStep(step.ID); err != nil {
			return "", false, err
		}
		return l.finishCached(toolName, key, cached)
	}

	// tool_started carries the idempotency key and the parameter hash, so the
	// audit log alone answers "what ran, with which binding".
	if _, err := l.store.AppendEvent(l.taskID, store.KindToolStarted, map[string]any{
		"type":            store.KindToolStarted,
		"tool":            toolName,
		"idempotency_key": key,
		"params_hash":     paramsHash,
	}); err != nil {
		return "", false, fmt.Errorf("记录 tool_started 失败：%w", err)
	}
	if err := l.store.MarkStepDispatched(step.ID); err != nil {
		return "", false, err
	}

	result, execErr := inner.Execute(ctx, callID, rawArgs, onUpdate)

	// A context cancellation is the caller's decision (run cancel): report it
	// and leave the step dispatched — the run is dying anyway.
	if execErr == nil && ctx.Err() != nil {
		execErr = ctx.Err()
	}
	if execErr != nil {
		return "", false, l.recordFailure(toolName, key, step.ID, actionType, execErr)
	}
	text := resultText(result)
	if result.IsError {
		// A tool-level failure is an answered question, not an unknown result:
		// reads retry, writes stop for a person only when replaying could
		// double the effect — which a failed answered call does not have.
		if _, err := l.store.AppendEvent(l.taskID, store.KindToolFinished, map[string]any{
			"type": store.KindToolFinished, "tool": toolName,
			"ok": false, "idempotency_key": key,
		}); err != nil {
			return "", false, fmt.Errorf("记录 tool_finished 失败：%w", err)
		}
		if mayAutoRetry(actionType) {
			if err := l.store.FailRunStep(step.ID); err != nil {
				return "", false, err
			}
		}
		return text, true, nil
	}

	if err := l.store.IdempotentRecord(key, toolName, text); err != nil {
		return "", false, err
	}
	if err := l.store.CompleteRunStep(step.ID); err != nil {
		return "", false, err
	}
	if _, err := l.store.AppendEvent(l.taskID, store.KindToolFinished, map[string]any{
		"type": store.KindToolFinished, "tool": toolName,
		"ok": true, "idempotency_key": key,
	}); err != nil {
		return "", false, fmt.Errorf("记录 tool_finished 失败：%w", err)
	}
	return text, false, nil
}

// recordFailure books a thrown error. Reads retry freely; a dispatched
// non-idempotent write with an unknown outcome is uncertain — never an
// implicit retry prompt.
func (l *Ledger) recordFailure(toolName, key, stepID, actionType string, cause error) error {
	if _, err := l.store.AppendEvent(l.taskID, store.KindToolFinished, map[string]any{
		"type": store.KindToolFinished, "tool": toolName,
		"ok": false, "idempotency_key": key,
	}); err != nil {
		return fmt.Errorf("记录 tool_finished 失败：%w", err)
	}
	if mayAutoRetry(actionType) {
		return l.store.FailRunStep(stepID)
	}
	if err := l.store.MarkStepUncertain(l.taskID, stepID); err != nil {
		return err
	}
	return fmt.Errorf("步骤结果未知（%s），已停待人工对账：%w", toolName, cause)
}

// finishCached closes a replayed step and books its tool_finished.
func (l *Ledger) finishCached(toolName, key, text string) (string, bool, error) {
	if _, err := l.store.AppendEvent(l.taskID, store.KindToolFinished, map[string]any{
		"type": store.KindToolFinished, "tool": toolName,
		"ok": true, "idempotency_key": key,
	}); err != nil {
		return "", false, fmt.Errorf("记录 tool_finished 失败：%w", err)
	}
	return text, false, nil
}

// ActionTypeFor maps a tool to its action class, the Rust backend's
// action_type_for: reads are read_only; unknown tools and other mutations
// are never assumed idempotent.
func ActionTypeFor(tool string) store.ActionType {
	switch tool {
	case "read", "ls", "grep", "find":
		return store.ActionTypeReadOnly
	case "edit", "write":
		// Workspace writes: a failed call left the file either old or new —
		// the result is known from the error text, so the class stays retryable
		// only when the write is a no-op replay. Conservative: not retryable.
		return store.ActionTypeIrreversible
	case "bash":
		return store.ActionTypeIrreversible
	default:
		return store.ActionTypeIrreversible
	}
}

// mayAutoRetry reports whether a failed step may be prepared again.
func mayAutoRetry(actionType string) bool {
	return actionType == string(store.ActionTypeReadOnly) || actionType == string(store.ActionTypeIdempotentWrite)
}

// resultText joins the text blocks of a tool result.
func resultText(result agent.AgentToolResult) string {
	parts := make([]string, 0, len(result.Content))
	for _, block := range result.Content {
		if text, ok := block.(ai.TextContent); ok {
			parts = append(parts, text.Text)
		}
	}
	out := ""
	for i, part := range parts {
		if i > 0 {
			out += "\n"
		}
		out += part
	}
	return out
}

func shortHash(s string) string {
	digest := sha256.Sum256([]byte(s))
	return hex.EncodeToString(digest[:])[:16]
}
