package main

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
)

func repoRoot() (string, error) {
	dir, err := os.Getwd()
	if err != nil {
		return "", err
	}
	for {
		if isFile(filepath.Join(dir, "apps", "cli", "go.mod")) &&
			isFile(filepath.Join(dir, "apps", "ui", "go.mod")) {
			return dir, nil
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			break
		}
		dir = parent
	}
	return "", errors.New("run: not inside the Pally repository")
}

func isFile(path string) bool {
	info, err := os.Stat(path)
	return err == nil && !info.IsDir()
}

func exe(name string) string {
	if envValue(os.Environ(), "OS") == "Windows_NT" || filepath.Separator == '\\' {
		return name + ".exe"
	}
	return name
}

func envValue(env []string, key string) string {
	for i := len(env) - 1; i >= 0; i-- {
		if k, v, ok := strings.Cut(env[i], "="); ok && k == key {
			return v
		}
	}
	return ""
}

func dataDir(env []string) string {
	if dir := envValue(env, "PALLY_DATA_DIR"); dir != "" {
		return dir
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return ".pally-go"
	}
	return filepath.Join(home, ".pally-go")
}

func withEnv(env []string, key, value string) []string {
	out := make([]string, 0, len(env)+1)
	for _, entry := range env {
		if k, _, ok := strings.Cut(entry, "="); !ok || k != key {
			out = append(out, entry)
		}
	}
	return append(out, key+"="+value)
}
