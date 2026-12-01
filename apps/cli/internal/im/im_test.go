package im

import (
	"os"
	"path/filepath"
	"testing"
)

func statFile(path string) (os.FileInfo, error) { return os.Stat(path) }

func TestStatusAllDisconnectedFresh(t *testing.T) {
	m, err := Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	status := m.Status()
	providers, _ := status["providers"].([]map[string]any)
	if len(providers) != len(All()) {
		t.Fatalf("providers = %+v", providers)
	}
	for _, p := range providers {
		if p["connected"] != false {
			t.Fatalf("fresh status must be disconnected: %+v", p)
		}
	}
}

func TestUnportedProvidersFailHonestly(t *testing.T) {
	m, _ := Open(t.TempDir())
	// WeChat needs a QR login flow this backend does not carry.
	if _, err := m.Connect(WeChat, "id", "secret", "", ""); err == nil {
		t.Fatal("wechat must be refused (not ported)")
	}
	// DingTalk connect is ported: it reaches the network and fails there (no
	// credentials), not with "not ported".
	if _, err := m.Connect(DingTalk, "", "secret", "", ""); err == nil {
		t.Fatal("dingtalk connect without app key must be refused")
	}
	// Slack is ported: connecting without an app-level token is refused for
	// the right reason, not as "not ported".
	if _, err := m.Connect(Slack, "", "xoxb-x", "", ""); err == nil {
		t.Fatal("slack connect without app token must be refused")
	}
}

func TestBindPersistsAndValidates(t *testing.T) {
	dir := t.TempDir()
	m, _ := Open(dir)
	if _, err := m.Bind(Feishu, "bad/id"); err == nil {
		t.Fatal("invalid bot id must be refused")
	}
	if _, err := m.Bind(Feishu, "b1"); err != nil {
		t.Fatal(err)
	}
	status := m.Status()
	providers, _ := status["providers"].([]map[string]any)
	found := false
	for _, p := range providers {
		if p["provider"] == "feishu" && p["bot_id"] == "b1" {
			found = true
		}
	}
	if !found {
		t.Fatalf("binding not reflected: %+v", providers)
	}
	// A fresh manager over the same directory sees the binding.
	m2, _ := Open(dir)
	if !bindingEquals(m2, Feishu, "b1") {
		t.Fatal("binding must persist")
	}
}

func bindingEquals(m *Manager, provider Provider, want string) bool {
	f, err := m.load()
	if err != nil {
		return false
	}
	return f.Bindings[string(provider)] == want
}

func TestIMFileIsPrivate(t *testing.T) {
	dir := t.TempDir()
	m, _ := Open(dir)
	if _, err := m.Bind(Telegram, "b1"); err != nil {
		t.Fatal(err)
	}
	info, err := statFile(filepath.Join(dir, "im.json"))
	if err != nil {
		t.Fatal(err)
	}
	if info.Mode().Perm() != 0o600 {
		t.Fatalf("im.json mode = %o", info.Mode().Perm())
	}
}
