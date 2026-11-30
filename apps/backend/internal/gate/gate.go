// Package gate is the tool admission gate: the one place a tool call is
// allowed to happen.
//
// It sits where the Rust backend's PolicyHook sits — after the runtime's
// effect admission and before execution — and does exactly what that hook
// does:
//
//  1. grade the action deterministically (policy.Engine);
//  2. record `policy_evaluated` so the verdict is auditable;
//  3. allow outright, deny outright, or stop for approval and wait in-flight
//     for a person's decision.
//
// The model never decides any of this, and no second execution path skips it.
package gate

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/MichaelKinsy/PiG/agent"

	"pally/backend/internal/approval"
	"pally/backend/internal/policy"
	"pally/backend/internal/store"
)

// Gate admits tool calls for one task.
type Gate struct {
	policy    *policy.Engine
	approvals *approval.Service
	store     *store.Store
	// taskID is the task this gate is bound to; every decision and approval
	// is recorded against it.
	taskID string
	// onApprovalNeeded tells the caller a task is now waiting for a person.
	// The task's state transition to waiting_approval happens here, before
	// the wait, exactly as in the Rust path.
	onApprovalNeeded func(req approval.Request)
	// Observer lets the caller stream approval events to a UI.
	observer func(Event)
}

// Event is what the gate reports upward.
type Event struct {
	Kind       string
	ApprovalID string
	Tool       string
	Risk       string
	Reason     string
}

// New builds a gate for one task.
func New(
	engine *policy.Engine,
	approvals *approval.Service,
	st *store.Store,
	taskID string,
	onApprovalNeeded func(approval.Request),
	observer func(Event),
) *Gate {
	return &Gate{
		policy:           engine,
		approvals:        approvals,
		store:            st,
		taskID:           taskID,
		onApprovalNeeded: onApprovalNeeded,
		observer:         observer,
	}
}

// Hook returns the BeforeToolCall hook PiG calls.
//
// A blocked call produces a tool result the model sees as a failure; a
// denial never silently becomes a success.
func (g *Gate) Hook() agent.BeforeToolCallHook {
	return func(ctx context.Context, toolCallID, toolName string, args json.RawMessage) agent.ToolCallHookResult {
		decision, err := g.admit(ctx, toolName, args)
		if err != nil {
			return agent.ToolCallHookResult{Block: true, Reason: err.Error(), Err: err}
		}
		if !decision.Allowed {
			// A hard denial is not approvable; the reason goes to the audit
			// log and the model gets the refusal.
			return agent.ToolCallHookResult{
				Block:  true,
				Reason: decision.Reason,
				Err:    fmt.Errorf("策略拒绝执行：%s", decision.Reason),
			}
		}
		return agent.ToolCallHookResult{}
	}
}

// admit grades the action, records the verdict and, when needed, waits for a
// person's decision.
func (g *Gate) admit(ctx context.Context, toolName string, args json.RawMessage) (policy.Decision, error) {
	params := map[string]any{}
	if len(args) > 0 {
		if err := json.Unmarshal(args, &params); err != nil {
			// A malformed payload is not a policy question; let the tool's own
			// schema validation answer it.
			params = map[string]any{"__raw": string(args)}
		}
	}
	action := policy.NewAction(ActionFor(toolName), ResourceFor(toolName, params), params)
	now := policy.NowMS()
	decision := g.policy.EvaluateWithFloor(action, DeclaredRisk(toolName), now)

	// The verdict is auditable: risk, allowance, reason, policy version and
	// the grant that decided it.
	if _, err := g.store.AppendEvent(g.taskID, store.KindPolicyEvaluated, map[string]any{
		"type":           store.KindPolicyEvaluated,
		"risk":           string(decision.Risk),
		"allowed":        decision.Allowed,
		"reason":         decision.Reason,
		"policy_version": decision.PolicyVersion,
		"grant_id":       decision.GrantID,
		"tool":           toolName,
	}); err != nil {
		return policy.Decision{}, fmt.Errorf("记录策略判定失败：%w", err)
	}

	if decision.Allowed {
		return decision, nil
	}
	if !decision.NeedsApproval {
		return decision, nil
	}

	req, err := g.approvals.Request(g.taskID, action, decision.Risk, now)
	if err != nil {
		return policy.Decision{}, fmt.Errorf("创建审批请求失败：%w", err)
	}
	if _, err := g.store.AppendEvent(g.taskID, store.KindApprovalRequested, map[string]any{
		"type":        store.KindApprovalRequested,
		"approval_id": req.ID,
	}); err != nil {
		return policy.Decision{}, fmt.Errorf("记录审批请求失败：%w", err)
	}
	if g.onApprovalNeeded != nil {
		g.onApprovalNeeded(req)
	}
	g.report(Event{
		Kind: "approval_requested", ApprovalID: req.ID, Tool: toolName,
		Risk: string(decision.Risk), Reason: decision.Reason,
	})

	decided, err := g.approvals.WaitDecided(ctx, req.ID)
	if err != nil {
		// A cancelled run leaves the approval row as it is and stops the call.
		return policy.Decision{}, err
	}
	if _, err := g.store.AppendEvent(g.taskID, store.KindApprovalDecided, map[string]any{
		"type":        store.KindApprovalDecided,
		"approval_id": decided.ID,
		"approved":    decided.Status == approval.StatusApproved,
		"reason":      decided.Reason,
	}); err != nil {
		return policy.Decision{}, fmt.Errorf("记录审批决定失败：%w", err)
	}
	g.report(Event{
		Kind: "approval_decided", ApprovalID: decided.ID, Tool: toolName,
		Risk: string(decision.Risk), Reason: string(decided.Status),
	})

	switch decided.Status {
	case approval.StatusApproved:
		// The person approved this exact binding; the action may run.
		decision.Allowed = true
		decision.NeedsApproval = false
		return decision, nil
	case approval.StatusDenied:
		decision.Allowed = false
		decision.NeedsApproval = false
		decision.Reason = "人工拒绝：" + decided.Reason
		return decision, nil
	default: // expired
		decision.Allowed = false
		decision.NeedsApproval = false
		decision.Reason = "审批已过期，未执行"
		return decision, nil
	}
}

func (g *Gate) report(ev Event) {
	if g.observer != nil {
		g.observer(ev)
	}
}

// ActionFor maps a tool name to its action class. The table mirrors the Rust
// backend's `tool_action`; a missing entry falls back to the bare tool name,
// which the engine grades R1 (and R1 is not on the auto list).
func ActionFor(tool string) string {
	// External MCP tools are unknown code to the host: always R2 (mcp.call),
	// never a bare name that could land in a lower default bucket.
	if strings.HasPrefix(tool, "mcp__") {
		return "mcp.call"
	}
	switch tool {
	case "read":
		return "fs.read"
	case "ls":
		return "fs.list"
	case "grep":
		return "fs.grep"
	case "find":
		return "fs.find"
	case "write":
		return "fs.write"
	case "edit":
		return "fs.edit"
	case "bash":
		return "shell.exec"
	case "mail_list", "mail_read", "photos_recent", "music_now_playing",
		"notes_list", "reminders_list", "calendar_today", "weather_get",
		"stock_quote", "fx_rate", "mood_check", "heart_rate_check", "sleep_check":
		return "connector.read"
	case "mail_send":
		return "mail.send"
	case "location_current":
		return "location.read"
	case "reminder_add":
		return "connector.write"
	case "calendar_add":
		return "calendar.write"
	case "spend_log":
		return "spend.log"
	case "spend_summary":
		return "spend.read"
	case "memory_save", "memory_delete":
		return "memory.write"
	case "memory_search":
		return "memory.read"
	case "meme_lookup":
		return "meme.read"
	case "skill_read":
		return "skill.read"
	case "soul_note":
		return "soul.write"
	case "project_note":
		return "project.write"
	case "craft_build":
		return "craft.build"
	case "task_dispatch":
		return "task.dispatch"
	case "task_steer":
		return "task.steer"
	case "task_cancel":
		return "task.cancel"
	case "todo", "goal", "plan_mode_start", "plan_mode_complete", "ask_user":
		return "agent.state"
	default:
		return tool
	}
}

// ResourceFor extracts the resource identifier a policy decision is about.
func ResourceFor(tool string, params map[string]any) string {
	switch tool {
	case "read", "write", "edit", "ls", "grep", "find":
		return str(params["path"])
	case "bash":
		return str(params["command"])
	case "mail_send":
		return str(params["to"])
	case "meme_lookup":
		return str(params["query"])
	case "skill_read":
		return str(params["name"])
	case "reminder_add", "calendar_add":
		return str(params["title"])
	}
	for _, key := range []string{"resource", "path", "url", "uri", "to", "command"} {
		if value, ok := params[key]; ok {
			return str(value)
		}
	}
	return ""
}

// DeclaredRisk is the tool's own risk floor: policy may raise it, never lower
// it. Internal file/process tools are policy-gated necessities, so they carry
// their table risk; unknown tools take R1.
func DeclaredRisk(tool string) policy.Risk {
	switch tool {
	case "read", "ls", "grep", "find":
		return policy.R0
	case "write", "edit", "bash":
		return policy.R2
	default:
		return policy.R1
	}
}

func str(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	return ""
}
