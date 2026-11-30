package extimport

import (
	"os"
	"path/filepath"
	"testing"
)

func TestScanAndApplySkill(t *testing.T) {
	home := t.TempDir()
	t.Setenv("HOME", home)
	dataDir := t.TempDir()
	// A source skill under ~/.claude/skills.
	src := filepath.Join(home, ".claude/skills", "writer")
	if err := os.MkdirAll(src, 0o700); err != nil {
		t.Fatal(err)
	}
	md := "---\nname: writer\ndescription: 写作技能\n---\nbody"
	if err := os.WriteFile(filepath.Join(src, "SKILL.md"), []byte(md), 0o600); err != nil {
		t.Fatal(err)
	}
	items := Scan(dataDir)
	if len(items) != 1 || items[0].ID != "skill:writer" || items[0].Description != "写作技能" {
		t.Fatalf("items = %+v", items)
	}
	if items[0].Installed {
		t.Fatal("must not be installed yet")
	}
	applied, err := Apply(dataDir, "skill:writer")
	if err != nil {
		t.Fatalf("apply: %v", err)
	}
	if applied.Action != "linked" {
		t.Fatalf("action = %s", applied.Action)
	}
	// A second apply reports exists, never overwrites.
	again, _ := Apply(dataDir, "skill:writer")
	if again.Action != "exists" {
		t.Fatalf("second action = %s", again.Action)
	}
}

func TestApplyUnknownIsNotExist(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	if _, err := Apply(t.TempDir(), "skill:nope"); err == nil {
		t.Fatal("unknown candidate must fail")
	}
	if _, err := Apply(t.TempDir(), "bogus"); err == nil {
		t.Fatal("bad kind must fail")
	}
}
