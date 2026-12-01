package tools

import (
	"context"
	"encoding/json"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/ai"
	"github.com/MichaelKinsy/PiG/coding/extension"
)

// definitionTool adapts a PiG extension.ToolDefinition (the shape the coding
// package exports built-in tools as) to the agent.AgentTool a session takes.
// Execute delegates to the definition's own Execute, so PiG's argument
// preparation, schema encoding and result shaping stay exactly upstream's.
type definitionTool struct {
	def extension.ToolDefinition
}

func (t *definitionTool) Name() string  { return t.def.Name }
func (t *definitionTool) Label() string { return t.def.Label }
func (t *definitionTool) ExecutionMode() agent.ToolExecutionMode {
	if t.def.ExecutionMode == "" {
		return agent.ToolModeParallel
	}
	return agent.ToolExecutionMode(t.def.ExecutionMode)
}

func (t *definitionTool) Schema() ai.ToolSchema {
	parameters := map[string]any{}
	if len(t.def.Parameters) > 0 {
		_ = json.Unmarshal(t.def.Parameters, &parameters)
	}
	return ai.ToolSchema{
		Name:        t.def.Name,
		Description: t.def.Description,
		Parameters:  parameters,
	}
}

func (t *definitionTool) Execute(ctx context.Context, callID string, rawArgs json.RawMessage, onUpdate agent.ToolUpdateCallback) (agent.AgentToolResult, error) {
	result, err := t.def.Execute(ctx, callID, rawArgs, extension.AgentToolUpdateCallback(onUpdate))
	if err != nil {
		return agent.AgentToolResult{}, err
	}
	return agent.AgentToolResult(result), nil
}
