package kit

// AskHub is the in-process question hub behind the ask_user tool. A question
// lives only in memory: a restart drops it and the tool reports failure to the
// model (the same rule as the Rust backend).

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"
)

// AskAnswer is one answer.
type AskAnswer struct {
	Values []string `json:"values"`
	Text   string   `json:"text"`
}

type pendingAsk struct {
	TaskID    string
	Payload   map[string]any
	CreatedAt int64
	Reply     chan AskAnswer
}

// AskHub holds pending questions.
type AskHub struct {
	mu      sync.Mutex
	pending map[string]*pendingAsk
}

// NewAskHub builds an empty hub.
func NewAskHub() *AskHub {
	return &AskHub{pending: map[string]*pendingAsk{}}
}

// Open registers a question and returns its id and a reply channel.
func (h *AskHub) Open(taskID string, payload map[string]any) (string, chan AskAnswer) {
	h.mu.Lock()
	defer h.mu.Unlock()
	id := fmt.Sprintf("ask-%d", time.Now().UnixNano())
	reply := make(chan AskAnswer, 1)
	h.pending[id] = &pendingAsk{TaskID: taskID, Payload: payload, CreatedAt: time.Now().UnixMilli(), Reply: reply}
	return id, reply
}

// Pending lists open questions, newest first.
func (h *AskHub) Pending() []map[string]any {
	h.mu.Lock()
	defer h.mu.Unlock()
	rows := make([]*pendingAsk, 0, len(h.pending))
	ids := make([]string, 0, len(h.pending))
	for id, p := range h.pending {
		ids = append(ids, id)
		rows = append(rows, p)
	}
	sort.SliceStable(rows, func(i, j int) bool { return rows[i].CreatedAt > rows[j].CreatedAt })
	out := make([]map[string]any, 0, len(rows))
	for i, p := range rows {
		_ = i
		out = append(out, map[string]any{
			"request_id": ids[i],
			"task_id":    p.TaskID,
			"created_at": p.CreatedAt,
			"ui":         p.Payload,
		})
	}
	return out
}

// Answer resolves one question.
func (h *AskHub) Answer(id string, values []string, text string) error {
	h.mu.Lock()
	p, ok := h.pending[id]
	if ok {
		delete(h.pending, id)
	}
	h.mu.Unlock()
	if !ok {
		return fmt.Errorf("问题不存在或已关闭")
	}
	select {
	case p.Reply <- AskAnswer{Values: values, Text: text}:
	default:
	}
	return nil
}

// ---------------------------------------------------------------------------
// ask_user
// ---------------------------------------------------------------------------

// AskUserTool asks the person one question and waits for the answer.
type AskUserTool struct {
	hub    *AskHub
	taskID string
}

func (t *AskUserTool) Name() string  { return "ask_user" }
func (t *AskUserTool) Label() string { return "" }
func (t *AskUserTool) ExecutionMode() agent.ToolExecutionMode {
	return agent.ToolModeSequential
}

func (t *AskUserTool) Schema() ai.ToolSchema {
	return ai.ToolSchema{
		Name:        "ask_user",
		Description: "任务推进中缺一个只有用户才能拍板的信息（二选一、确认继续、要个口令）时直接问，别自己猜；问题会弹到用户的界面上等回答。",
		Parameters: map[string]any{
			"type": "object",
			"properties": map[string]any{
				"question": map[string]any{"type": "string", "description": "问题本身"},
				"choices": map[string]any{
					"type": "array", "items": map[string]any{"type": "string"},
					"description": "给选项即成选择题；不给则为自由输入",
				},
				"allow_multiple": map[string]any{"type": "boolean", "description": "选择题是否可多选"},
			},
			"required":             []string{"question"},
			"additionalProperties": false,
		},
	}
}

func (t *AskUserTool) Execute(ctx context.Context, _ string, rawArgs json.RawMessage, _ agent.ToolUpdateCallback) (agent.AgentToolResult, error) {
	var args struct {
		Question      string   `json:"question"`
		Choices       []string `json:"choices"`
		AllowMultiple bool     `json:"allow_multiple"`
	}
	if err := json.Unmarshal(rawArgs, &args); err != nil {
		return errorResult("ask_user 参数无法解析：" + err.Error()), nil
	}
	question := strings.TrimSpace(args.Question)
	if question == "" {
		return errorResult("ask_user：question 不能为空"), nil
	}
	payload := map[string]any{"kind": "input", "question": question}
	if len(args.Choices) > 0 {
		payload["kind"] = "selector"
		payload["choices"] = args.Choices
		if args.AllowMultiple {
			payload["allow_multiple"] = true
		}
	}
	id, reply := t.hub.Open(t.taskID, payload)
	select {
	case answer := <-reply:
		parts := []string{}
		if len(answer.Values) > 0 {
			parts = append(parts, "用户选择："+strings.Join(answer.Values, "、"))
		}
		if text := strings.TrimSpace(answer.Text); text != "" {
			parts = append(parts, "用户回答："+text)
		}
		if len(parts) == 0 {
			return textResult("用户未给出有效回答。"), nil
		}
		return textResult(strings.Join(parts, "；")), nil
	case <-ctx.Done():
		// The run was cancelled: the question is dropped and the model learns.
		t.hub.Answer(id, nil, "")
		return errorResult("任务已取消，问题作废"), nil
	}
}

// strings is imported for TrimSpace/Join; kept local to avoid a wide import
// list in the tool file.
var _ = strings.TrimSpace
