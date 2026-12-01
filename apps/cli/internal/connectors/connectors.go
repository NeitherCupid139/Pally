// Package connectors tracks which local connectors are connected.
//
// Apple Mail / Calendar / Reminders are macOS system apps reached through
// AppleScript: connecting means the OS granted automation permission, and the
// only honest way to know is to read once. Third-party mailboxes (Gmail /
// Outlook) need OAuth + IMAP and are not ported yet.
package connectors

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

// apple connectors are the macOS system apps.
var apple = []string{"mail", "calendar", "reminders"}

// remote connectors need OAuth/IMAP (not ported).
var remote = []string{"gmail", "outlook"}

// Supported lists every connectable id.
func Supported() []string {
	out := append([]string{}, apple...)
	out = append(out, remote...)
	return out
}

// IsApple reports whether id is a macOS system connector.
func IsApple(id string) bool {
	for _, a := range apple {
		if a == id {
			return true
		}
	}
	return false
}

// IsSupported reports whether id is connectable at all.
func IsSupported(id string) bool {
	for _, a := range Supported() {
		if a == id {
			return true
		}
	}
	return false
}

// Label is the human name of a connector.
func Label(id string) string {
	switch id {
	case "mail":
		return "Apple Mail"
	case "calendar":
		return "Apple Calendar"
	case "reminders":
		return "Apple Reminders"
	case "gmail":
		return "Gmail"
	case "outlook":
		return "Outlook"
	default:
		return "未知连接器"
	}
}

// file is the connectors.json shape: non-sensitive state only.
type file struct {
	Apple  []string            `json:"apple"`
	Remote map[string][]string `json:"remote,omitempty"`
}

// Manager owns connectors.json.
type Manager struct {
	mu   sync.Mutex
	path string
}

// Open loads the manager rooted at a data directory.
func Open(dataDir string) (*Manager, error) {
	return &Manager{path: filepath.Join(dataDir, "connectors.json")}, nil
}

func (m *Manager) load() (file, error) {
	data, err := os.ReadFile(m.path)
	if errors.Is(err, os.ErrNotExist) {
		return file{}, nil
	}
	if err != nil {
		return file{}, err
	}
	var f file
	if len(data) == 0 {
		return file{}, nil
	}
	if err := json.Unmarshal(data, &f); err != nil {
		return file{}, fmt.Errorf("connectors.json 不合法：%w", err)
	}
	// Drop ids this build does not know (an old file may name a removed one).
	kept := make([]string, 0, len(f.Apple))
	for _, id := range f.Apple {
		if IsApple(id) {
			kept = append(kept, id)
		}
	}
	f.Apple = kept
	return f, nil
}

func (m *Manager) save(f file) error {
	data, err := json.MarshalIndent(f, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(m.path), 0o700); err != nil {
		return err
	}
	return os.WriteFile(m.path, append(data, '\n'), 0o600)
}

// Enabled lists connected ids.
func (m *Manager) Enabled() ([]string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	f, err := m.load()
	if err != nil {
		return nil, err
	}
	return f.Apple, nil
}

// Status reports each connector's connected flag.
func (m *Manager) Status() ([]map[string]any, error) {
	enabled, err := m.Enabled()
	if err != nil {
		return nil, err
	}
	on := map[string]bool{}
	for _, id := range enabled {
		on[id] = true
	}
	out := make([]map[string]any, 0, len(Supported()))
	for _, id := range Supported() {
		out = append(out, map[string]any{"id": id, "connected": on[id]})
	}
	return out, nil
}

// Set connects (probe first) or disconnects an Apple connector.
func (m *Manager) Set(id string, connected bool) error {
	if !IsSupported(id) {
		return fmt.Errorf("未知连接器：%s", id)
	}
	if !IsApple(id) {
		return fmt.Errorf("%s 需要 OAuth/IMAP，尚未移植", Label(id))
	}
	if connected {
		if err := probe(id); err != nil {
			return err
		}
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	f, err := m.load()
	if err != nil {
		return err
	}
	next := make([]string, 0, len(f.Apple))
	for _, existing := range f.Apple {
		if existing != id {
			next = append(next, existing)
		}
	}
	if connected {
		next = append(next, id)
	}
	f.Apple = next
	return m.save(f)
}

// probe reads once through AppleScript: connecting is only claimed when a real
// read succeeds, never because a flag flipped.
func probe(id string) error {
	if _, err := os.Stat("/usr/bin/osascript"); err != nil {
		return fmt.Errorf("%s 需要 macOS 的 AppleScript 自动化权限", Label(id))
	}
	var script string
	switch id {
	case "mail":
		script = `tell application "Mail" to count accounts`
	case "calendar":
		script = `tell application "Calendar" to count calendars`
	case "reminders":
		script = `tell application "Reminders" to count lists`
	default:
		return fmt.Errorf("未知连接器：%s", id)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	out, err := exec.CommandContext(ctx, "/usr/bin/osascript", "-e", script).CombinedOutput()
	if err != nil {
		msg := strings.TrimSpace(string(out))
		if msg == "" {
			msg = err.Error()
		}
		return fmt.Errorf("%s 读取失败（可能未授予自动化权限）：%s", Label(id), msg)
	}
	return nil
}
