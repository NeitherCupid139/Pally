// Package extimport scans other local agents' skills and MCP configs so the
// settings page can offer a one-click migration. Scan is read-only and never
// returns secret values; apply re-reads the source and writes only into
// Pally's own files (the Rust backend's ext_import rules).
package extimport

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// Candidate is one migratable extension.
type Candidate struct {
	ID          string   `json:"id"`
	Kind        string   `json:"kind"`
	Name        string   `json:"name"`
	Sources     []string `json:"sources"`
	Description string   `json:"description"`
	Installed   bool     `json:"installed"`
	HasSecret   bool     `json:"has_secret"`
}

// Applied is the result of applying one candidate.
type Applied struct {
	ID     string `json:"id"`
	Kind   string `json:"kind"`
	Name   string `json:"name"`
	Action string `json:"action"` // linked | merged | exists
}

func home() string {
	h, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return h
}

// skillDirs are the other agents' skill directories.
func skillDirs() []struct {
	Source string
	Path   string
} {
	h := home()
	if h == "" {
		return nil
	}
	return []struct {
		Source string
		Path   string
	}{
		{"claude", filepath.Join(h, ".claude/skills")},
		{"codex", filepath.Join(h, ".codex/skills")},
		{"gemini", filepath.Join(h, ".gemini/skills")},
		{"opencode", filepath.Join(h, ".config/opencode/skills")},
		{"cursor", filepath.Join(h, ".cursor/skills")},
		{"agents", filepath.Join(h, ".agents/skills")},
	}
}

// validName rejects path separators and hidden entries (names become file and
// mcp.json key names).
func validName(name string) bool {
	return name != "" && !strings.HasPrefix(name, ".") &&
		!strings.ContainsAny(name, "/\\\x00")
}

// stripJSONC drops whole-line // comments (OpenCode's config is JSONC).
func stripJSONC(text string) string {
	var b strings.Builder
	for _, line := range strings.Split(text, "\n") {
		if strings.HasPrefix(strings.TrimSpace(line), "//") {
			continue
		}
		b.WriteString(line)
		b.WriteString("\n")
	}
	return b.String()
}

func readJSON(path string) map[string]any {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var v map[string]any
	if json.Unmarshal([]byte(stripJSONC(string(data))), &v) != nil {
		return nil
	}
	return v
}

func stringMap(v any) map[string]string {
	obj, _ := v.(map[string]any)
	out := map[string]string{}
	for k, val := range obj {
		if s, ok := val.(string); ok {
			out[k] = s
		}
	}
	return out
}

// skillDescription reads SKILL.md's frontmatter description.
func skillDescription(path string) string {
	data, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	lines := strings.Split(string(data), "\n")
	if len(lines) == 0 || strings.TrimSpace(lines[0]) != "---" {
		return ""
	}
	for i := 1; i < len(lines); i++ {
		t := strings.TrimSpace(lines[i])
		if t == "---" {
			break
		}
		value, ok := strings.CutPrefix(t, "description:")
		if !ok {
			continue
		}
		value = strings.TrimSpace(value)
		if value == ">" || value == "|" || value == ">-" || value == "|-" || value == ">+" || value == "|+" {
			parts := []string{}
			for j := i + 1; j < len(lines); j++ {
				if strings.TrimSpace(lines[j]) == "" {
					continue
				}
				if !strings.HasPrefix(lines[j], " ") && !strings.HasPrefix(lines[j], "\t") {
					break
				}
				parts = append(parts, strings.TrimSpace(lines[j]))
			}
			return strings.Join(parts, " ")
		}
		return strings.Trim(value, `"'`)
	}
	return ""
}

// Scan reads every source, deduplicated by name (first source wins).
func Scan(dataDir string) []Candidate {
	skills := map[string]*Candidate{}
	for _, dir := range skillDirs() {
		entries, err := os.ReadDir(dir.Path)
		if err != nil {
			continue
		}
		for _, entry := range entries {
			name := entry.Name()
			if !validName(name) {
				continue
			}
			skillMD := filepath.Join(dir.Path, name, "SKILL.md")
			info, err := os.Stat(skillMD)
			if err != nil || info.IsDir() {
				continue
			}
			if existing, ok := skills[name]; ok {
				if !contains(existing.Sources, dir.Source) {
					existing.Sources = append(existing.Sources, dir.Source)
				}
				continue
			}
			skills[name] = &Candidate{
				ID: "skill:" + name, Kind: "skill", Name: name,
				Sources: []string{dir.Source}, Description: skillDescription(skillMD),
			}
		}
	}
	known := localSkillNames(dataDir)
	for _, c := range skills {
		c.Installed = known[c.Name]
	}

	mcps := scanMCPs()
	configured := localMCPNames(dataDir)
	for _, c := range mcps {
		c.Installed = configured[c.Name]
	}

	out := []Candidate{}
	for _, c := range skills {
		out = append(out, *c)
	}
	for _, c := range mcps {
		out = append(out, *c)
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].Kind != out[j].Kind {
			return out[i].Kind < out[j].Kind
		}
		return out[i].Name < out[j].Name
	})
	return out
}

func scanMCPs() []*Candidate {
	h := home()
	if h == "" {
		return nil
	}
	out := map[string]*Candidate{}
	add := func(source, name string, hasSecret bool, description string) {
		if !validName(name) {
			return
		}
		if existing, ok := out[name]; ok {
			if !contains(existing.Sources, source) {
				existing.Sources = append(existing.Sources, source)
			}
			return
		}
		out[name] = &Candidate{
			ID: "mcp:" + name, Kind: "mcp", Name: name,
			Sources: []string{source}, Description: description, HasSecret: hasSecret,
		}
	}
	// ~/.claude.json, ~/.cursor/mcp.json, ~/.gemini/settings.json
	for _, src := range []struct {
		Source string
		Path   string
	}{
		{"claude", filepath.Join(h, ".claude.json")},
		{"cursor", filepath.Join(h, ".cursor/mcp.json")},
		{"gemini", filepath.Join(h, ".gemini/settings.json")},
	} {
		if doc := readJSON(src.Path); doc != nil {
			if servers, ok := doc["mcpServers"].(map[string]any); ok {
				for name, raw := range servers {
					entry, _ := raw.(map[string]any)
					desc := "stdio"
					if _, ok := entry["url"]; ok {
						desc = "http"
					}
					secret := len(stringMap(entry["env"])) > 0 || len(stringMap(entry["headers"])) > 0
					add(src.Source, name, secret, desc)
				}
			}
		}
	}
	// ~/.config/opencode/opencode.json (`mcp` key)
	if doc := readJSON(filepath.Join(h, ".config/opencode/opencode.json")); doc != nil {
		if servers, ok := doc["mcp"].(map[string]any); ok {
			for name, raw := range servers {
				entry, _ := raw.(map[string]any)
				desc := "stdio"
				if _, ok := entry["url"]; ok {
					desc = "http"
				}
				secret := len(stringMap(entry["environment"])) > 0 || len(stringMap(entry["headers"])) > 0
				add("opencode", name, secret, desc)
			}
		}
	}
	return mapValues(out)
}

func mapValues(m map[string]*Candidate) []*Candidate {
	out := make([]*Candidate, 0, len(m))
	for _, c := range m {
		out = append(out, c)
	}
	return out
}

func contains(list []string, value string) bool {
	for _, v := range list {
		if v == value {
			return true
		}
	}
	return false
}

// localSkillNames reads Pally's own skills.json names.
func localSkillNames(dataDir string) map[string]bool {
	out := map[string]bool{}
	data, err := os.ReadFile(filepath.Join(dataDir, "skills.json"))
	if err != nil {
		return out
	}
	var skills []struct {
		Name string `json:"name"`
	}
	if json.Unmarshal(data, &skills) == nil {
		for _, s := range skills {
			out[s.Name] = true
		}
	}
	return out
}

// localMCPNames reads Pally's own mcp.json names.
func localMCPNames(dataDir string) map[string]bool {
	out := map[string]bool{}
	doc := readJSON(filepath.Join(dataDir, "mcp.json"))
	if servers, ok := doc["mcpServers"].(map[string]any); ok {
		for name := range servers {
			out[name] = true
		}
	}
	return out
}

// Apply migrates one candidate: a skill directory is symlinked into Pally's
// skills directory, an MCP entry is merged into mcp.json. Existing names are
// never overwritten.
func Apply(dataDir, id string) (Applied, error) {
	kind, name, _ := strings.Cut(id, ":")
	if !validName(name) {
		return Applied{}, os.ErrInvalid
	}
	switch kind {
	case "skill":
		for _, dir := range skillDirs() {
			src := filepath.Join(dir.Path, name)
			if info, err := os.Stat(filepath.Join(src, "SKILL.md")); err != nil || info.IsDir() {
				continue
			}
			link := filepath.Join(dataDir, "skills", name)
			if _, err := os.Lstat(link); err == nil {
				return Applied{ID: id, Kind: kind, Name: name, Action: "exists"}, nil
			}
			if err := os.MkdirAll(filepath.Dir(link), 0o700); err != nil {
				return Applied{}, err
			}
			if err := os.Symlink(src, link); err != nil {
				return Applied{}, err
			}
			return Applied{ID: id, Kind: kind, Name: name, Action: "linked"}, nil
		}
		return Applied{}, os.ErrNotExist
	case "mcp":
		if localMCPNames(dataDir)[name] {
			return Applied{ID: id, Kind: kind, Name: name, Action: "exists"}, nil
		}
		h := home()
		if h == "" {
			return Applied{}, os.ErrNotExist
		}
		// Re-read the source (the scan did not keep secret values).
		for _, src := range []struct {
			Path  string
			Key   string
			Extra string
		}{
			{filepath.Join(h, ".claude.json"), "mcpServers", ""},
			{filepath.Join(h, ".cursor/mcp.json"), "mcpServers", ""},
			{filepath.Join(h, ".gemini/settings.json"), "mcpServers", ""},
			{filepath.Join(h, ".config/opencode/opencode.json"), "mcp", "environment"},
		} {
			doc := readJSON(src.Path)
			if doc == nil {
				continue
			}
			servers, _ := doc[src.Key].(map[string]any)
			raw, ok := servers[name]
			if !ok {
				continue
			}
			entry, _ := raw.(map[string]any)
			target := filepath.Join(dataDir, "mcp.json")
			existing := readJSON(target)
			if existing == nil {
				existing = map[string]any{"mcpServers": map[string]any{}}
			}
			mcpServers, _ := existing["mcpServers"].(map[string]any)
			if mcpServers == nil {
				mcpServers = map[string]any{}
				existing["mcpServers"] = mcpServers
			}
			mcpServers[name] = entry
			data, err := json.MarshalIndent(existing, "", "  ")
			if err != nil {
				return Applied{}, err
			}
			if err := os.MkdirAll(filepath.Dir(target), 0o700); err != nil {
				return Applied{}, err
			}
			if err := os.WriteFile(target, append(data, '\n'), 0o600); err != nil {
				return Applied{}, err
			}
			return Applied{ID: id, Kind: kind, Name: name, Action: "merged"}, nil
		}
		return Applied{}, os.ErrNotExist
	default:
		return Applied{}, os.ErrInvalid
	}
}
