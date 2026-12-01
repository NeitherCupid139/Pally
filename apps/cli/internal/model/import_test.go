package model

import (
	"os"
	"path/filepath"
	"testing"
)

func TestScanPiReadsProviders(t *testing.T) {
	dir := t.TempDir()
	agent := filepath.Join(dir, ".pi/agent")
	if err := os.MkdirAll(agent, 0o700); err != nil {
		t.Fatal(err)
	}
	settings := `{"defaultProvider":"magpie","defaultModel":"claude-sonnet-4"}`
	models := `{"providers":{"magpie":{"api":"openai-completions","baseUrl":"https://api.example.com","apiKey":"sk-x","name":"Magpie"}}}`
	_ = os.WriteFile(filepath.Join(agent, "settings.json"), []byte(settings), 0o600)
	_ = os.WriteFile(filepath.Join(agent, "models.json"), []byte(models), 0o600)
	t.Setenv("HOME", dir)
	got := scanPi()
	if len(got) != 1 {
		t.Fatalf("candidates = %+v", got)
	}
	c := got[0]
	if c.ID != "pi:magpie" || c.API != "openai-compatible" || c.BaseURL != "https://api.example.com" {
		t.Fatalf("candidate = %+v", c)
	}
	if !c.HasKey {
		t.Fatal("key presence must be reported")
	}
	if c.Model != "claude-sonnet-4" {
		t.Fatalf("model = %q", c.Model)
	}
}

func TestScanMissingFilesYieldNothing(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("HOME", dir)
	if got := Scan(); len(got) != 0 {
		t.Fatalf("candidates = %+v", got)
	}
}
