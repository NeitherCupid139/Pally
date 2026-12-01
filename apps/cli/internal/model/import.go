// Package model scans other local tools' model configs so the settings page
// can offer a one-click import. Candidates carry no secrets: only whether a
// key exists, never its value (the same rule as the Rust backend).
package model

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/BurntSushi/toml"
)

// ImportCandidate is one importable model configuration.
type ImportCandidate struct {
	ID            string `json:"id"`
	Source        string `json:"source"`
	Provider      string `json:"provider"`
	API           string `json:"api"`
	BaseURL       string `json:"base_url"`
	Model         string `json:"model"`
	ModelLabel    string `json:"model_label,omitempty"`
	ContextWindow int64  `json:"context_window,omitempty"`
	HasKey        bool   `json:"has_key"`
	Secret        string `json:"-"`
}

// Scan reads pi / OpenCode / Codex configs under the user's home directory.
// Missing or unreadable files yield no candidates, never an error.
func Scan() []ImportCandidate {
	out := []ImportCandidate{}
	out = append(out, scanPi()...)
	out = append(out, scanOpenCode()...)
	out = append(out, scanCodex()...)
	return out
}

func home() string {
	h, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return h
}

func readJSON(path string) map[string]any {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil
	}
	var v map[string]any
	if json.Unmarshal(data, &v) != nil {
		return nil
	}
	return v
}

func secretish(s string) bool { return strings.TrimSpace(s) != "" }

// scanPi reads ~/.pi/agent/settings.json + models.json.
func scanPi() []ImportCandidate {
	h := home()
	if h == "" {
		return nil
	}
	dir := filepath.Join(h, ".pi/agent")
	settings := readJSON(filepath.Join(dir, "settings.json"))
	models := readJSON(filepath.Join(dir, "models.json"))
	if models == nil {
		return nil
	}
	defaultProvider, _ := settings["defaultProvider"].(string)
	defaultModel, _ := settings["defaultModel"].(string)
	providers, _ := models["providers"].(map[string]any)
	if providers == nil {
		return nil
	}
	out := []ImportCandidate{}
	for pid, raw := range providers {
		p, _ := raw.(map[string]any)
		if p == nil {
			continue
		}
		apiField, _ := p["api"].(string)
		api := ""
		switch {
		case strings.Contains(apiField, "anthropic"):
			api = "anthropic"
		case strings.Contains(apiField, "openai"):
			api = "openai-compatible"
		default:
			continue
		}
		baseURL, _ := p["baseUrl"].(string)
		if baseURL == "" {
			continue
		}
		model := defaultModel
		if defaultProvider != pid || model == "" {
			model, _ = p["name"].(string)
			if model == "" {
				model = pid
			}
		}
		key, _ := p["apiKey"].(string)
		label, _ := p["name"].(string)
		out = append(out, ImportCandidate{
			ID: "pi:" + pid, Source: "pi", Provider: pid, API: api,
			BaseURL: baseURL, Model: model, ModelLabel: label,
			ContextWindow: piContextWindow(p, model), HasKey: secretish(key), Secret: key,
		})
	}
	sort.SliceStable(out, func(i, j int) bool {
		di := out[i].Provider != defaultProvider
		dj := out[j].Provider != defaultProvider
		if di != dj {
			return !di
		}
		return out[i].Provider < out[j].Provider
	})
	return out
}

func piContextWindow(p map[string]any, model string) int64 {
	models, _ := p["models"].([]any)
	for _, raw := range models {
		m, _ := raw.(map[string]any)
		if m == nil {
			continue
		}
		if id, _ := m["id"].(string); id == model {
			if n, ok := m["contextWindow"].(float64); ok {
				return int64(n)
			}
		}
	}
	if n, ok := p["contextWindow"].(float64); ok {
		return int64(n)
	}
	return 0
}

// scanOpenCode reads ~/.config/opencode/opencode.json (+ auth.json for keys).
func scanOpenCode() []ImportCandidate {
	h := home()
	if h == "" {
		return nil
	}
	cfg := readJSON(filepath.Join(h, ".config/opencode/opencode.json"))
	if cfg == nil {
		return nil
	}
	auth := readJSON(filepath.Join(h, ".local/share/opencode/auth.json"))
	defaultModel, _ := cfg["model"].(string)
	defProv, defModel := "", ""
	if before, after, ok := strings.Cut(defaultModel, "/"); ok {
		defProv, defModel = before, after
	}
	providers, _ := cfg["provider"].(map[string]any)
	if providers == nil {
		return nil
	}
	out := []ImportCandidate{}
	for pid, raw := range providers {
		p, _ := raw.(map[string]any)
		if p == nil {
			continue
		}
		npm, _ := p["npm"].(string)
		api := ""
		switch {
		case strings.Contains(npm, "anthropic"):
			api = "anthropic"
		case strings.Contains(npm, "openai"):
			api = "openai-compatible"
		default:
			continue
		}
		options, _ := p["options"].(map[string]any)
		baseURL, _ := options["baseURL"].(string)
		if baseURL == "" {
			continue
		}
		key, _ := options["apiKey"].(string)
		if !secretish(key) && auth != nil {
			if entry, ok := auth[pid].(map[string]any); ok {
				authKey, _ := entry["key"].(string)
				key = authKey
			}
		}
		model := ""
		if defProv == pid {
			model = defModel
		}
		out = append(out, ImportCandidate{
			ID: "opencode:" + pid, Source: "opencode", Provider: pid, API: api,
			BaseURL: baseURL, Model: model, HasKey: secretish(key), Secret: key,
		})
	}
	sort.SliceStable(out, func(i, j int) bool {
		di := out[i].Provider != defProv
		dj := out[j].Provider != defProv
		if di != dj {
			return !di
		}
		return out[i].Provider < out[j].Provider
	})
	return out
}

// scanCodex reads ~/.codex/config.toml (+ auth.json / env for the key).
func scanCodex() []ImportCandidate {
	h := home()
	if h == "" {
		return nil
	}
	dir := filepath.Join(h, ".codex")
	data, err := os.ReadFile(filepath.Join(dir, "config.toml"))
	if err != nil {
		return nil
	}
	var cfg map[string]any
	if toml.Unmarshal(data, &cfg) != nil {
		return nil
	}
	model, _ := cfg["model"].(string)
	active, _ := cfg["model_provider"].(string)
	if active == "" {
		active = "openai"
	}
	openaiKey := os.Getenv("OPENAI_API_KEY")
	if auth := readJSON(filepath.Join(dir, "auth.json")); auth != nil {
		if k, _ := auth["OPENAI_API_KEY"].(string); secretish(k) {
			openaiKey = k
		}
	}
	providers, _ := cfg["model_providers"].(map[string]any)
	out := []ImportCandidate{}
	for pid, raw := range providers {
		p, _ := raw.(map[string]any)
		if p == nil {
			continue
		}
		baseURL, _ := p["base_url"].(string)
		if baseURL == "" {
			continue
		}
		envKey, _ := p["env_key"].(string)
		secret := ""
		if envKey != "" {
			secret = os.Getenv(envKey)
		}
		if pid == "openai" && !secretish(secret) {
			secret = openaiKey
		}
		hasKey := secretish(secret)
		m := ""
		if pid == active {
			m = model
		}
		out = append(out, ImportCandidate{
			ID: "codex:" + pid, Source: "codex", Provider: pid, API: "openai-compatible",
			BaseURL: baseURL, Model: m, HasKey: hasKey, Secret: secret,
		})
	}
	sort.SliceStable(out, func(i, j int) bool {
		ai := out[i].Provider != active
		aj := out[j].Provider != active
		if ai != aj {
			return !ai
		}
		return out[i].Provider < out[j].Provider
	})
	return out
}
