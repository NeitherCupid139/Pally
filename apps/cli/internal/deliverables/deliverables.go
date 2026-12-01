// Package deliverables lists files the agent produced: absolute paths a
// successful task's reply references, kept only when inside that task's
// workspace. Paths outside the workspace are never listed (a reply can name
// anything, including its own database).
package deliverables

import (
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// File is one delivered file.
type File struct {
	Path    string `json:"path"`
	Name    string `json:"name"`
	Dir     string `json:"dir"`
	Size    int64  `json:"size"`
	ModTime int64  `json:"modified_at"`
	TaskID  string `json:"task_id"`
}

// TaskResult is the minimal task row the scanner needs.
type TaskResult struct {
	ID      string
	State   string
	Result  string
	WorkDir string
}

var markdownLink = regexp.MustCompile(`\]\(([^)\n]+)\)`)

// List scans successful task results for referenced paths under each task's
// workspace, deduplicated, newest modification first.
func List(tasks []TaskResult, defaultWorkDir string, limit int) []File {
	if limit <= 0 || limit > 300 {
		limit = 100
	}
	seen := map[string]bool{}
	out := []File{}
	for _, task := range tasks {
		if task.State != "succeeded" || task.Result == "" {
			continue
		}
		work := task.WorkDir
		if work == "" {
			work = defaultWorkDir
		}
		work, err := filepath.Abs(work)
		if err != nil {
			continue
		}
		for _, raw := range referencedPaths(task.Result) {
			path := resolve(raw, work)
			if path == "" {
				continue
			}
			rel, err := filepath.Rel(work, path)
			if err != nil || strings.HasPrefix(rel, "..") {
				continue
			}
			if seen[path] {
				continue
			}
			info, err := os.Stat(path)
			if err != nil || info.IsDir() {
				continue
			}
			seen[path] = true
			dir := filepath.Dir(rel)
			if dir == "." {
				dir = ""
			}
			out = append(out, File{
				Path: path, Name: filepath.Base(path), Dir: dir,
				Size: info.Size(), ModTime: info.ModTime().UnixMilli(), TaskID: task.ID,
			})
			if len(out) >= limit {
				return out
			}
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].ModTime > out[j].ModTime })
	return out
}

// referencedPaths finds markdown links, inline code spans and bare absolute
// paths in a reply.
func referencedPaths(text string) []string {
	raw := []string{}
	for _, m := range markdownLink.FindAllStringSubmatch(text, -1) {
		raw = append(raw, strings.TrimSpace(m[1]))
	}
	// Inline code spans (single line only).
	spanStart := -1
	for i, r := range text {
		if r != '`' {
			continue
		}
		if spanStart >= 0 {
			span := text[spanStart:i]
			if !strings.Contains(span, "\n") {
				raw = append(raw, strings.TrimSpace(span))
			}
			spanStart = -1
		} else {
			spanStart = i + 1
		}
	}
	// Bare absolute paths at a boundary.
	for i := 0; i < len(text); i++ {
		if text[i] != '/' && !(text[i] == '~' && i+1 < len(text) && text[i+1] == '/') {
			continue
		}
		if i > 0 && !isBoundary(text[i-1]) {
			continue
		}
		end := i
		for end < len(text) && !isDelimiter(text[end]) {
			end++
		}
		raw = append(raw, text[i:end])
	}
	return raw
}

func isBoundary(b byte) bool {
	switch b {
	case ' ', '\t', '\n', '\r', '(', '[', '<', '"', '\'', '`', ':':
		return true
	}
	return false
}

func isDelimiter(b byte) bool {
	switch b {
	case ' ', '\t', '\n', '\r', ')', ']', '}', '>', '"', '\'', '`', ',', ';', ':', '|':
		return true
	}
	return false
}

// resolve turns a token into an absolute path, expanding a leading ~/.
func resolve(raw, work string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" || strings.ContainsAny(raw, " \n") {
		return ""
	}
	if strings.HasPrefix(raw, "~/") {
		home, err := os.UserHomeDir()
		if err != nil {
			return ""
		}
		raw = filepath.Join(home, raw[2:])
	}
	if !filepath.IsAbs(raw) {
		raw = filepath.Join(work, raw)
	}
	return filepath.Clean(raw)
}
