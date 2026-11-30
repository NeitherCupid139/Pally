// Package kit implements Pally's built-in session tools (todo / goal /
// plan_mode / ask_user). They are ordinary AgentTools: every call goes through
// the same policy gate and ledger as the file tools (the Rust backend's
// in-process Kit tools, ADR-0047).
package kit

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"sync/atomic"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"

	"pally/backend/internal/store"
)

// Tools returns the Kit toolset bound to one task.
func Tools(st *store.Store, taskID string, hub *AskHub) []agent.AgentTool {
	var planMode atomic.Bool
	return []agent.AgentTool{
		&TodoTool{store: st, taskID: taskID},
		&GoalTool{store: st, taskID: taskID},
		&PlanModeStartTool{flag: &planMode},
		&PlanModeCompleteTool{flag: &planMode},
		&AskUserTool{hub: hub, taskID: taskID},
	}
}

// ---------------------------------------------------------------------------
// todo
// ---------------------------------------------------------------------------

// TodoTool maintains the task checklist.
type TodoTool struct {
	store  *store.Store
	taskID string
}

func (t *TodoTool) Name() string  { return "todo" }
func (t *TodoTool) Label() string { return "" }
func (t *TodoTool) ExecutionMode() agent.ToolExecutionMode {
	return agent.ToolModeSequential
}

func (t *TodoTool) Schema() ai.ToolSchema {
	return ai.ToolSchema{
		Name:        "todo",
		Description: "维护本任务的待办清单（add / update / list）。多步任务先列出再动手：一次只留一条 in_progress，做完并验证过才标 completed。",
		Parameters: map[string]any{
			"type": "object",
			"properties": map[string]any{
				"action": map[string]any{
					"type": "string", "enum": []string{"add", "update", "list"},
					"description": "add=新增；update=推进状态；list=查看（缺省）",
				},
				"content": map[string]any{"type": "string", "description": "add：待办内容"},
				"id":      map[string]any{"type": "string", "description": "update：待办行 id（list 返回）"},
				"status": map[string]any{
					"type": "string", "enum": []string{"pending", "in_progress", "completed"},
					"description": "update：新状态",
				},
			},
			"additionalProperties": false,
		},
	}
}

func (t *TodoTool) Execute(ctx context.Context, _ string, rawArgs json.RawMessage, _ agent.ToolUpdateCallback) (agent.AgentToolResult, error) {
	var args struct {
		Action  string `json:"action"`
		Content string `json:"content"`
		ID      string `json:"id"`
		Status  string `json:"status"`
	}
	if err := json.Unmarshal(rawArgs, &args); err != nil {
		return errorResult("todo 参数无法解析：" + err.Error()), nil
	}
	switch args.Action {
	case "add":
		content := strings.TrimSpace(args.Content)
		if content == "" {
			return errorResult("todo：add 需要 content"), nil
		}
		id, err := t.store.TodoAdd(t.taskID, content)
		if err != nil {
			return errorResult(err.Error()), nil
		}
		return textResult(fmt.Sprintf("已添加待办 %s：%s", id, content)), nil
	case "update":
		if args.ID == "" || args.Status == "" {
			return errorResult("todo：update 需要 id 与 status"), nil
		}
		ok, err := t.store.TodoSetStatus(t.taskID, args.ID, args.Status)
		if err != nil {
			return errorResult(err.Error()), nil
		}
		if !ok {
			return textResult(fmt.Sprintf("待办 %s 不存在（先 list 查看当前清单）", args.ID)), nil
		}
		return textResult(fmt.Sprintf("待办 %s → %s", args.ID, args.Status)), nil
	default:
		rows, err := t.store.Todos(t.taskID)
		if err != nil {
			return errorResult(err.Error()), nil
		}
		if len(rows) == 0 {
			return textResult("（本任务还没有待办）"), nil
		}
		lines := make([]string, 0, len(rows))
		for _, row := range rows {
			lines = append(lines, fmt.Sprintf("- [%s] %s（%s）", row.Status, row.Content, row.ID))
		}
		return textResult(strings.Join(lines, "\n")), nil
	}
}

// ---------------------------------------------------------------------------
// goal
// ---------------------------------------------------------------------------

// GoalTool records the task's one-line goal.
type GoalTool struct {
	store  *store.Store
	taskID string
}

func (t *GoalTool) Name() string  { return "goal" }
func (t *GoalTool) Label() string { return "" }
func (t *GoalTool) ExecutionMode() agent.ToolExecutionMode {
	return agent.ToolModeSequential
}

func (t *GoalTool) Schema() ai.ToolSchema {
	return ai.ToolSchema{
		Name:        "goal",
		Description: "记录本任务的一句话目标（start / update / finish / show）。任务有贯穿始终的目标或预算时用它；一个任务同时只有一个目标。",
		Parameters: map[string]any{
			"type": "object",
			"properties": map[string]any{
				"action": map[string]any{
					"type": "string", "enum": []string{"start", "update", "finish", "show"},
					"description": "start=立目标（旧的自动归档）；update=记阶段进展；finish=目标达成/放弃；show=查看（缺省）",
				},
				"statement": map[string]any{"type": "string", "description": "start：一句话目标"},
				"notes":     map[string]any{"type": "string", "description": "update：阶段进展备注"},
			},
			"additionalProperties": false,
		},
	}
}

func (t *GoalTool) Execute(ctx context.Context, _ string, rawArgs json.RawMessage, _ agent.ToolUpdateCallback) (agent.AgentToolResult, error) {
	var args struct {
		Action    string `json:"action"`
		Statement string `json:"statement"`
		Notes     string `json:"notes"`
	}
	if err := json.Unmarshal(rawArgs, &args); err != nil {
		return errorResult("goal 参数无法解析：" + err.Error()), nil
	}
	switch args.Action {
	case "start":
		statement := strings.TrimSpace(args.Statement)
		if statement == "" {
			return errorResult("goal：start 需要 statement"), nil
		}
		if err := t.store.GoalStart(t.taskID, statement); err != nil {
			return errorResult(err.Error()), nil
		}
		return textResult(fmt.Sprintf("目标已立：%s（旧目标已归档）", statement)), nil
	case "update":
		ok, err := t.store.GoalUpdateNotes(t.taskID, args.Notes)
		if err != nil {
			return errorResult(err.Error()), nil
		}
		if !ok {
			return textResult("（没有活动目标：先 start 立一个）"), nil
		}
		return textResult("目标进展已记录"), nil
	case "finish":
		ok, err := t.store.GoalArchive(t.taskID)
		if err != nil {
			return errorResult(err.Error()), nil
		}
		if !ok {
			return textResult("（没有活动目标）"), nil
		}
		return textResult("目标已归档"), nil
	default:
		statement, notes, ok, err := t.store.GoalActive(t.taskID)
		if err != nil {
			return errorResult(err.Error()), nil
		}
		if !ok {
			return textResult("（没有活动目标）"), nil
		}
		if notes == "" {
			return textResult("当前目标：" + statement), nil
		}
		return textResult("当前目标：" + statement + "\n进展：" + notes), nil
	}
}

// ---------------------------------------------------------------------------
// plan_mode
// ---------------------------------------------------------------------------

// PlanModeStartTool enters read-only planning.
type PlanModeStartTool struct {
	flag *atomic.Bool
}

func (t *PlanModeStartTool) Name() string  { return "plan_mode_start" }
func (t *PlanModeStartTool) Label() string { return "" }
func (t *PlanModeStartTool) ExecutionMode() agent.ToolExecutionMode {
	return agent.ToolModeSequential
}

func (t *PlanModeStartTool) Schema() ai.ToolSchema {
	return ai.ToolSchema{
		Name:        "plan_mode_start",
		Description: "进入只读规划模式：此后只能读（read/grep/find/ls）与本组工具，想清楚后用 plan_mode_complete 交方案。大改动（重构 / 设计）先用它。",
		Parameters:  map[string]any{"type": "object", "properties": map[string]any{}, "additionalProperties": false},
	}
}

func (t *PlanModeStartTool) Execute(ctx context.Context, _ string, _ json.RawMessage, _ agent.ToolUpdateCallback) (agent.AgentToolResult, error) {
	t.flag.Store(true)
	return textResult("已进入只读规划模式：现在只能读，想清楚后用 plan_mode_complete 交方案。"), nil
}

// PlanModeCompleteTool exits planning with a plan.
type PlanModeCompleteTool struct {
	flag *atomic.Bool
}

func (t *PlanModeCompleteTool) Name() string  { return "plan_mode_complete" }
func (t *PlanModeCompleteTool) Label() string { return "" }
func (t *PlanModeCompleteTool) ExecutionMode() agent.ToolExecutionMode {
	return agent.ToolModeSequential
}

func (t *PlanModeCompleteTool) Schema() ai.ToolSchema {
	return ai.ToolSchema{
		Name:        "plan_mode_complete",
		Description: "退出规划模式并提交 Markdown 方案（范围 / 步骤 / 风险 / 验收标准）。提交方案不等于获准动手，执行仍要过审批闸门。",
		Parameters: map[string]any{
			"type": "object",
			"properties": map[string]any{
				"plan": map[string]any{"type": "string", "description": "Markdown 方案全文"},
			},
			"required":             []string{"plan"},
			"additionalProperties": false,
		},
	}
}

func (t *PlanModeCompleteTool) Execute(ctx context.Context, _ string, rawArgs json.RawMessage, _ agent.ToolUpdateCallback) (agent.AgentToolResult, error) {
	var args struct {
		Plan string `json:"plan"`
	}
	if err := json.Unmarshal(rawArgs, &args); err != nil {
		return errorResult("plan_mode_complete 参数无法解析：" + err.Error()), nil
	}
	plan := strings.TrimSpace(args.Plan)
	if plan == "" {
		return errorResult("plan_mode_complete：plan 不能为空"), nil
	}
	t.flag.Store(false)
	return textResult("已退出规划模式。方案如下，等用户拍板；未经批准不要动手。\n\n" + plan), nil
}

func textResult(text string) agent.AgentToolResult {
	return agent.AgentToolResult{Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}}}
}

func errorResult(text string) agent.AgentToolResult {
	return agent.AgentToolResult{Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}}, IsError: true}
}
