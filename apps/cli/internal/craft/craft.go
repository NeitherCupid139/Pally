// Package craft lists the small web apps the model wrote (ADR-0037): each is a
// directory under <work_dir>/craft/<id>/ with an HTML entry.
package craft

import (
	"os"
	"path/filepath"
	"sort"
)

// App is one craft app.
type App struct {
	ID    string `json:"id"`
	Dir   string `json:"dir"`
	Entry string `json:"entry,omitempty"`
}

// Root is the craft directory of a workspace.
func Root(workDir string) string { return filepath.Join(workDir, "craft") }

// List reads the craft directory; a missing directory is an empty list.
func List(workDir string) []App {
	root := Root(workDir)
	entries, err := os.ReadDir(root)
	if err != nil {
		return []App{}
	}
	out := []App{}
	for _, e := range entries {
		if !e.IsDir() {
			continue
		}
		id := e.Name()
		dir := filepath.Join(root, id)
		entry := ""
		for _, candidate := range []string{"index.html", "index.htm"} {
			if _, err := os.Stat(filepath.Join(dir, candidate)); err == nil {
				entry = filepath.Join(dir, candidate)
				break
			}
		}
		out = append(out, App{ID: id, Dir: dir, Entry: entry})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].ID < out[j].ID })
	return out
}
