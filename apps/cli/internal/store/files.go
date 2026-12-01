package store

// File-backed configuration: skills and MCP servers live in JSON documents
// under the data directory, the same shape the Rust backend used
// (skills.json / mcp.json), so an existing installation's files carry over.

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"sync"
)

// Skill is one instruction package.
type Skill struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	Instructions string `json:"instructions"`
	Enabled      bool   `json:"enabled"`
}

// MCPServer is one MCP server entry (mcpServers map value).
type MCPServer struct {
	Command string            `json:"command,omitempty"`
	Args    []string          `json:"args,omitempty"`
	Env     map[string]string `json:"env,omitempty"`
	URL     string            `json:"url,omitempty"`
	Headers map[string]string `json:"headers,omitempty"`
}

var fileMu sync.Mutex

func readJSONFile(path string, v any) error {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if len(data) == 0 {
		return nil
	}
	return json.Unmarshal(data, v)
}

func writeJSONFile(path string, v any) error {
	data, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	return os.WriteFile(path, append(data, '\n'), 0o600)
}

// SkillsFile lists skills from <data_dir>/skills.json.
func (s *Store) SkillsFile() ([]Skill, error) {
	fileMu.Lock()
	defer fileMu.Unlock()
	var skills []Skill
	if err := readJSONFile(filepath.Join(s.dataDir(), "skills.json"), &skills); err != nil {
		return nil, fmt.Errorf("read skills: %w", err)
	}
	if skills == nil {
		skills = []Skill{}
	}
	return skills, nil
}

// SkillSave upserts a skill (id empty = create).
func (s *Store) SkillSave(skill Skill) (Skill, error) {
	fileMu.Lock()
	defer fileMu.Unlock()
	path := filepath.Join(s.dataDir(), "skills.json")
	var skills []Skill
	if err := readJSONFile(path, &skills); err != nil {
		return Skill{}, fmt.Errorf("read skills: %w", err)
	}
	if skill.ID == "" {
		skill.ID = newID()
		skills = append(skills, skill)
	} else {
		found := false
		for i := range skills {
			if skills[i].ID == skill.ID {
				skills[i] = skill
				found = true
				break
			}
		}
		if !found {
			return Skill{}, fmt.Errorf("技能不存在：%s", skill.ID)
		}
	}
	if err := writeJSONFile(path, skills); err != nil {
		return Skill{}, fmt.Errorf("write skills: %w", err)
	}
	return skill, nil
}

// SkillRemove deletes a skill by id.
func (s *Store) SkillRemove(id string) (bool, error) {
	fileMu.Lock()
	defer fileMu.Unlock()
	path := filepath.Join(s.dataDir(), "skills.json")
	var skills []Skill
	if err := readJSONFile(path, &skills); err != nil {
		return false, fmt.Errorf("read skills: %w", err)
	}
	out := skills[:0]
	found := false
	for _, sk := range skills {
		if sk.ID == id {
			found = true
			continue
		}
		out = append(out, sk)
	}
	if !found {
		return false, nil
	}
	if err := writeJSONFile(path, out); err != nil {
		return false, fmt.Errorf("write skills: %w", err)
	}
	return true, nil
}

// SkillToggle flips a skill's enabled flag.
func (s *Store) SkillToggle(id string, enabled bool) (bool, error) {
	fileMu.Lock()
	defer fileMu.Unlock()
	path := filepath.Join(s.dataDir(), "skills.json")
	var skills []Skill
	if err := readJSONFile(path, &skills); err != nil {
		return false, fmt.Errorf("read skills: %w", err)
	}
	found := false
	for i := range skills {
		if skills[i].ID == id {
			skills[i].Enabled = enabled
			found = true
			break
		}
	}
	if !found {
		return false, nil
	}
	if err := writeJSONFile(path, skills); err != nil {
		return false, fmt.Errorf("write skills: %w", err)
	}
	return true, nil
}

// MCPServers lists <data_dir>/mcp.json's mcpServers map, name-sorted.
func (s *Store) MCPServers() (map[string]MCPServer, error) {
	fileMu.Lock()
	defer fileMu.Unlock()
	var doc struct {
		MCPServers map[string]MCPServer `json:"mcpServers"`
	}
	if err := readJSONFile(filepath.Join(s.dataDir(), "mcp.json"), &doc); err != nil {
		return nil, fmt.Errorf("read mcp: %w", err)
	}
	if doc.MCPServers == nil {
		doc.MCPServers = map[string]MCPServer{}
	}
	return doc.MCPServers, nil
}

// MCPSave upserts one server entry.
func (s *Store) MCPSave(name string, server MCPServer) error {
	fileMu.Lock()
	defer fileMu.Unlock()
	path := filepath.Join(s.dataDir(), "mcp.json")
	var doc struct {
		MCPServers map[string]MCPServer `json:"mcpServers"`
	}
	if err := readJSONFile(path, &doc); err != nil {
		return fmt.Errorf("read mcp: %w", err)
	}
	if doc.MCPServers == nil {
		doc.MCPServers = map[string]MCPServer{}
	}
	doc.MCPServers[name] = server
	if err := writeJSONFile(path, doc); err != nil {
		return fmt.Errorf("write mcp: %w", err)
	}
	return nil
}

// MCPRemove deletes one server entry.
func (s *Store) MCPRemove(name string) (bool, error) {
	fileMu.Lock()
	defer fileMu.Unlock()
	path := filepath.Join(s.dataDir(), "mcp.json")
	var doc struct {
		MCPServers map[string]MCPServer `json:"mcpServers"`
	}
	if err := readJSONFile(path, &doc); err != nil {
		return false, fmt.Errorf("read mcp: %w", err)
	}
	if _, ok := doc.MCPServers[name]; !ok {
		return false, nil
	}
	delete(doc.MCPServers, name)
	if err := writeJSONFile(path, doc); err != nil {
		return false, fmt.Errorf("write mcp: %w", err)
	}
	return true, nil
}

// MCPSortedNames lists server names for a stable UI order.
func MCPSortedNames(servers map[string]MCPServer) []string {
	names := make([]string, 0, len(servers))
	for name := range servers {
		names = append(names, name)
	}
	sort.Strings(names)
	return names
}
