package deliverables

import (
	"os"
	"path/filepath"
	"testing"
)

func TestListKeepsOnlyWorkspaceFiles(t *testing.T) {
	dir := t.TempDir()
	inside := filepath.Join(dir, "report.md")
	if err := os.WriteFile(inside, []byte("hello"), 0o600); err != nil {
		t.Fatal(err)
	}
	outside := filepath.Join(t.TempDir(), "secret.txt")
	if err := os.WriteFile(outside, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	tasks := []TaskResult{{
		ID: "t1", State: "succeeded",
		Result: "已生成 `" + inside + "` 与 " + outside,
	}}
	files := List(tasks, dir, 10)
	if len(files) != 1 || files[0].Name != "report.md" {
		t.Fatalf("files = %+v", files)
	}
}

func TestListIgnoresUnfinishedTasks(t *testing.T) {
	dir := t.TempDir()
	inside := filepath.Join(dir, "a.txt")
	_ = os.WriteFile(inside, []byte("x"), 0o600)
	files := List([]TaskResult{{ID: "t1", State: "running", Result: "`" + inside + "`"}}, dir, 10)
	if len(files) != 0 {
		t.Fatalf("files = %+v", files)
	}
}

func TestReferencedPathsFindsMarkdownLinksAndCode(t *testing.T) {
	got := referencedPaths("看 [报告](/tmp/r.md) 和 `~/notes.md`，还有 /tmp/x.txt")
	// The same token may surface from two scanners (markdown link and bare
	// path); callers dedupe by resolved path, so assert on the distinct set.
	want := map[string]bool{"/tmp/r.md": true, "~/notes.md": true, "/tmp/x.txt": true}
	distinct := map[string]bool{}
	for _, p := range got {
		distinct[p] = true
	}
	if len(distinct) != 3 {
		t.Fatalf("paths = %+v", distinct)
	}
	for p := range want {
		if !distinct[p] {
			t.Fatalf("missing %s in %+v", p, distinct)
		}
	}
}
