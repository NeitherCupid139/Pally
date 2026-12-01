package connectors

import (
	"os"
	"path/filepath"
	"testing"
)

func TestStatusAndUnknownConnector(t *testing.T) {
	dir := t.TempDir()
	m, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	status, err := m.Status()
	if err != nil {
		t.Fatal(err)
	}
	if len(status) != len(Supported()) {
		t.Fatalf("status = %+v", status)
	}
	for _, row := range status {
		if row["connected"] != false {
			t.Fatalf("fresh status must be disconnected: %+v", row)
		}
	}
	if err := m.Set("nope", true); err == nil {
		t.Fatal("unknown connector must be refused")
	}
	if err := m.Set("gmail", true); err == nil {
		t.Fatal("remote connector must be refused (not ported)")
	}
}

func TestDisconnectRemovesState(t *testing.T) {
	dir := t.TempDir()
	m, _ := Open(dir)
	// Write state directly so the test does not depend on AppleScript.
	raw := `{"apple":["calendar"]}`
	if err := os.WriteFile(filepath.Join(dir, "connectors.json"), []byte(raw), 0o600); err != nil {
		t.Fatal(err)
	}
	enabled, err := m.Enabled()
	if err != nil || len(enabled) != 1 || enabled[0] != "calendar" {
		t.Fatalf("enabled = %+v %v", enabled, err)
	}
	if err := m.Set("calendar", false); err != nil {
		t.Fatal(err)
	}
	enabled, _ = m.Enabled()
	if len(enabled) != 0 {
		t.Fatalf("enabled after disconnect = %+v", enabled)
	}
}
