// Registry: the toolset Pally exposes, every entry gate-admitted and
// ledger-booked. The file tools are PiG's own (coding.Create*ToolDefinition
// builds them from the same internal tools the Pi binary ships); bash is
// Pally's thin shell. No second implementation of a file tool exists here.
package tools

import (
	"fmt"

	"github.com/MichaelKinsy/PiG/agent"
	"github.com/MichaelKinsy/PiG/coding"

	"pally/backend/internal/store"
)

// Registry holds the wrapped tools of one work dir. A registry is built once
// (EnableTools); each run wraps its tools with that run's ledger via WrapAll.
type Registry struct {
	tools map[string]agent.AgentTool
}

// WrapAll returns every registry tool wrapped by the ledger, in Names() order.
func (r *Registry) WrapAll(ledger *Ledger) ([]agent.AgentTool, error) {
	out := make([]agent.AgentTool, 0, len(r.tools))
	for _, name := range r.Names() {
		tool, ok := r.tools[name]
		if !ok {
			return nil, fmt.Errorf("tools: %s 不在注册表", name)
		}
		out = append(out, ledger.Wrap(tool))
	}
	return out, nil
}

// NewRegistry builds the file tools from PiG plus the bash shell, unwrapped:
// each run wraps them with its own ledger (WrapAll), so the bookkeeping spans
// exactly the run.
func NewRegistry(cwd string, st *store.Store) (*Registry, error) {
	fileTools, err := pigFileTools(cwd)
	if err != nil {
		return nil, err
	}
	set := map[string]agent.AgentTool{}
	for _, tool := range fileTools {
		set[tool.Name()] = tool
	}
	set["bash"] = &Bash{CWD: cwd}
	for _, tool := range LiveTools(st, cwd) {
		set[tool.Name()] = tool
	}
	return &Registry{tools: set}, nil
}

// Add mounts external tools (MCP) into the registry. Names are expected to
// be prefixed by their owner so two servers cannot collide (mcp__<server>__*).
func (r *Registry) Add(tools ...agent.AgentTool) {
	for _, tool := range tools {
		r.tools[tool.Name()] = tool
	}
}

// Get returns the wrapped tool by name.
func (r *Registry) Get(name string) (agent.AgentTool, bool) {
	tool, ok := r.tools[name]
	return tool, ok
}

// Names lists the registry's tool names in a stable order.
func (r *Registry) Names() []string {
	order := []string{"read", "write", "edit", "grep", "find", "ls", "bash"}
	out := make([]string, 0, len(r.tools))
	for _, name := range order {
		if _, ok := r.tools[name]; ok {
			out = append(out, name)
		}
	}
	return out
}

// AgentTools returns the wrapped tools in Names() order.
func (r *Registry) AgentTools() []agent.AgentTool {
	out := make([]agent.AgentTool, 0, len(r.tools))
	for _, name := range r.Names() {
		out = append(out, r.tools[name])
	}
	return out
}

// pigFileTools builds PiG's read / write / edit / grep / find / ls tools for
// cwd. The coding package exports one Definition constructor per tool; a
// definition's Execute delegates to the underlying AgentTool, so unwrapping
// is not needed — we wrap the definition's Execute by hand to keep PiG's
// argument preparation and schema encoding intact.
func pigFileTools(cwd string) ([]agent.AgentTool, error) {
	readDef := coding.CreateReadToolDefinition(cwd, nil)
	writeDef := coding.CreateWriteToolDefinition(cwd, nil)
	editDef := coding.CreateEditToolDefinition(cwd, nil)
	grepDef := coding.CreateGrepToolDefinition(cwd, nil)
	findDef := coding.CreateFindToolDefinition(cwd, nil)
	lsDef := coding.CreateLsToolDefinition(cwd, nil)
	wrapped := []agent.AgentTool{
		&definitionTool{def: readDef},
		&definitionTool{def: writeDef},
		&definitionTool{def: editDef},
		&definitionTool{def: grepDef},
		&definitionTool{def: findDef},
		&definitionTool{def: lsDef},
	}
	for _, tool := range wrapped {
		if tool.Schema().Parameters == nil {
			return nil, fmt.Errorf("tools: %s schema 未编码", tool.Name())
		}
	}
	return wrapped, nil
}
