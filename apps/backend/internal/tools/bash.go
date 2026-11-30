package tools

import (
	"context"
	"encoding/json"
	"fmt"
	"os/exec"
	"strings"
	"time"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"
)

// bashLimits are the Rust backend's bash tool limits: a 1–600s timeout
// (default 120) and a 64 KiB output cap.
const (
	bashDefaultTimeout = 120 * time.Second
	bashMaxTimeout     = 600 * time.Second
	bashMaxOutputBytes = 64 * 1024
)

// Bash runs one shell command in the work dir. PiG's bash tool lives in an
// internal package and coding exports no definition for it, so this is
// Pally's own thin shell — the policy gate's necessity exception (AGENTS.md
// 铁律 10). It is wrapped by the gate and the ledger like every other tool.
type Bash struct {
	CWD string
}

func (b *Bash) Name() string                           { return "bash" }
func (b *Bash) Label() string                          { return "" }
func (b *Bash) ExecutionMode() agent.ToolExecutionMode { return agent.ToolModeParallel }

func (b *Bash) Schema() ai.ToolSchema {
	return ai.ToolSchema{
		Name:        "bash",
		Description: "在工作区执行一条 shell 命令（非交互）；返回合并后的 stdout/stderr 与退出码。",
		Parameters: map[string]any{
			"type": "object",
			"properties": map[string]any{
				"command": map[string]any{"type": "string", "description": "要执行的命令"},
				"timeout": map[string]any{"type": "integer", "description": "超时秒数（默认 120，上限 600）"},
			},
			"required": []string{"command"},
		},
	}
}

func (b *Bash) Execute(ctx context.Context, _ string, rawArgs json.RawMessage, _ agent.ToolUpdateCallback) (agent.AgentToolResult, error) {
	var args struct {
		Command string `json:"command"`
		Timeout int    `json:"timeout"`
	}
	if err := json.Unmarshal(rawArgs, &args); err != nil {
		return errorResult("bash 参数无法解析：" + err.Error()), nil
	}
	if strings.TrimSpace(args.Command) == "" {
		return errorResult("bash 缺少 command 参数"), nil
	}
	timeout := time.Duration(args.Timeout) * time.Second
	if timeout <= 0 {
		timeout = bashDefaultTimeout
	}
	if timeout > bashMaxTimeout {
		timeout = bashMaxTimeout
	}
	runCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	cmd := exec.CommandContext(runCtx, "sh", "-c", args.Command)
	cmd.Dir = b.CWD
	out, err := cmd.CombinedOutput()
	if runCtx.Err() == context.DeadlineExceeded {
		return errorResult(fmt.Sprintf("命令超时（%s）：%s", timeout, args.Command)), nil
	}
	if runCtx.Err() != nil {
		return errorResult("命令已取消"), nil
	}
	if err != nil {
		if _, isExit := err.(*exec.ExitError); !isExit {
			return errorResult(fmt.Sprintf("执行失败：%s：%v", args.Command, err)), nil
		}
	}
	code := 0
	if exit, isExit := err.(*exec.ExitError); isExit {
		code = exit.ExitCode()
	}
	text := truncateBytes(string(out), bashMaxOutputBytes)
	if strings.TrimSpace(text) == "" {
		text = fmt.Sprintf("（无输出，退出码 %d）", code)
	} else if code != 0 {
		text += fmt.Sprintf("\n（退出码 %d）", code)
	}
	return agent.AgentToolResult{
		Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}},
		IsError: code != 0,
	}, nil
}

func errorResult(text string) agent.AgentToolResult {
	return agent.AgentToolResult{
		Content: []ai.ToolResultMessageContent{ai.TextContent{Text: text}},
		IsError: true,
	}
}

func truncateBytes(text string, max int) string {
	if len(text) <= max {
		return text
	}
	cut := text[:max]
	// Do not split a UTF-8 rune in half.
	for len(cut) > 0 && !validTail(cut) {
		cut = cut[:len(cut)-1]
	}
	return cut + "…"
}

func validTail(s string) bool {
	for i := len(s) - 1; i >= 0 && i >= len(s)-4; i-- {
		if s[i]&0xC0 != 0x80 {
			return s[i]&0x80 == 0 || len(s)-i >= 4 || (s[i]&0x70 == 0x60 && len(s)-i >= 2) ||
				(s[i]&0xF0 == 0xE0 && len(s)-i >= 3) || (s[i]&0xF8 == 0xF0 && len(s)-i >= 4)
		}
	}
	return true
}
