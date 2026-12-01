package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// builder turns source directories into short-lived binaries. Builds are
// content-addressed so repeated launches reuse the exact same sources.
type builder struct {
	runner runner
}

func (b builder) build(dir, out string, targets ...string) error {
	root := b.runner.root
	key, err := buildKey(filepath.Join(root, dir), targets, embeddedSources(root, dir)...)
	if err != nil {
		key = ""
	}
	cached := ""
	if key != "" {
		cached = filepath.Join(cacheDir(), key)
		if isFile(cached) && copyFile(cached, out) == nil {
			return nil
		}
	}

	tmpOut := out + ".building"
	defer os.Remove(tmpOut)
	cmd := exec.Command("go", append([]string{"build", "-o", tmpOut}, targets...)...)
	cmd.Dir = filepath.Join(b.runner.root, dir)
	cmd.Env = b.runner.env
	cmd.Stdout = b.runner.streams.out
	cmd.Stderr = b.runner.streams.errOut
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("build %s: %w", dir, err)
	}
	if err := os.Rename(tmpOut, out); err != nil {
		return err
	}
	if cached != "" {
		_ = os.MkdirAll(filepath.Dir(cached), 0o700)
		_ = copyFile(out, cached)
	}
	return nil
}

func (r runner) command(bin string, env []string, args ...string) *exec.Cmd {
	cmd := exec.Command(bin, args...)
	cmd.Dir = r.root
	cmd.Env = env
	cmd.Stdin = r.streams.in
	cmd.Stdout = r.streams.out
	cmd.Stderr = r.streams.errOut
	return cmd
}

func buildKey(dir string, targets []string, extraDirs ...string) (string, error) {
	h := sha256.New()
	_, _ = io.WriteString(h, runtime.Version())
	_, _ = io.WriteString(h, "\x00")
	_, _ = io.WriteString(h, strings.Join(targets, "\x00"))
	for _, key := range []string{"GOOS", "GOARCH", "CGO_ENABLED", "GOFLAGS", "GOEXPERIMENT"} {
		_, _ = io.WriteString(h, "\x00")
		_, _ = io.WriteString(h, envValue(os.Environ(), key))
	}

	if err := walkSource(dir, h); err != nil {
		return "", err
	}
	for _, extra := range extraDirs {
		if err := walkSource(extra, h); err != nil {
			return "", err
		}
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

// embeddedSources lists the true sources copied into an app's embed tree.
// A change there must invalidate that app's cached binary.
func embeddedSources(root, dir string) []string {
	if dir != "apps/ui" {
		return nil
	}
	return []string{
		filepath.Join(root, "shared", "ui"),
		filepath.Join(root, "shared", "components"),
	}
}

func walkSource(dir string, h io.Writer) error {
	return filepath.WalkDir(dir, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if entry.IsDir() {
			name := entry.Name()
			if path != dir && (strings.HasPrefix(name, ".") || name == "node_modules" || name == "dist") {
				return filepath.SkipDir
			}
			return nil
		}
		rel, err := filepath.Rel(dir, path)
		if err != nil {
			return err
		}
		_, _ = io.WriteString(h, rel)
		f, err := os.Open(path)
		if err != nil {
			return err
		}
		_, err = io.Copy(h, f)
		_ = f.Close()
		return err
	})
}

func cacheDir() string {
	if dir := os.Getenv("PALLY_RUN_CACHE"); dir != "" {
		return dir
	}
	base, err := os.UserCacheDir()
	if err != nil {
		return ""
	}
	return filepath.Join(base, "pally", "run")
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o700)
	if err != nil {
		return err
	}
	_, err = io.Copy(out, in)
	if closeErr := out.Close(); err == nil {
		err = closeErr
	}
	return err
}
