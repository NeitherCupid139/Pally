package main

import (
	"context"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

type discovery struct {
	Addr  string `json:"addr"`
	Token string `json:"token"`
}

// cliSupervisor makes one decision: reuse a healthy local CLI or start one.
type cliSupervisor struct {
	runner  runner
	bin     string
	dataDir string
}

func (s cliSupervisor) ensure(ctx context.Context) (*managedProcess, error) {
	if cliReady(ctx, s.dataDir) {
		return nil, nil
	}

	proc, err := startManaged(s.runner.command(s.bin, s.cliEnv()))
	if err != nil {
		return nil, fmt.Errorf("start local CLI: %w", err)
	}

	waitCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	tick := time.NewTicker(100 * time.Millisecond)
	defer tick.Stop()

	for {
		if cliReady(waitCtx, s.dataDir) {
			return proc, nil
		}
		select {
		case err := <-proc.done:
			return nil, fmt.Errorf("local CLI exited before ready: %w", err)
		case <-tick.C:
		case <-waitCtx.Done():
			proc.stop()
			return nil, fmt.Errorf("waiting for local CLI: %w", waitCtx.Err())
		}
	}
}

func (s cliSupervisor) cliEnv() []string {
	env := s.runner.env
	if envValue(env, "PALLY_MODEL") == "" && envValue(env, "PALLY_OFFLINE") == "" {
		env = withEnv(env, "PALLY_OFFLINE", "1")
	}
	return env
}

func cliReady(ctx context.Context, dir string) bool {
	raw, err := os.ReadFile(filepath.Join(dir, "ipc.json"))
	if err != nil {
		return false
	}
	var d discovery
	if json.Unmarshal(raw, &d) != nil {
		return false
	}
	return healthy(ctx, d)
}

func healthy(ctx context.Context, d discovery) bool {
	if d.Addr == "" || d.Token == "" || !loopback(d.Addr) {
		return false
	}
	ctx, cancel := context.WithTimeout(ctx, time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://"+d.Addr+"/api/health", nil)
	if err != nil {
		return false
	}
	req.Header.Set("x-pally-token", d.Token)
	resp, err := (&http.Client{}).Do(req)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	return resp.StatusCode == http.StatusOK
}

func loopback(addr string) bool {
	host, _, err := net.SplitHostPort(addr)
	if err != nil {
		return false
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}
