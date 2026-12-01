package craft

import (
	"os"
	"path/filepath"
	"testing"
)

func TestListReadsAppDirectories(t *testing.T) {
	work := t.TempDir()
	if apps := List(work); len(apps) != 0 {
		t.Fatalf("apps = %+v", apps)
	}
	dir := filepath.Join(Root(work), "hello")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<h1>hi</h1>"), 0o600); err != nil {
		t.Fatal(err)
	}
	apps := List(work)
	if len(apps) != 1 || apps[0].ID != "hello" || apps[0].Entry == "" {
		t.Fatalf("apps = %+v", apps)
	}
}
