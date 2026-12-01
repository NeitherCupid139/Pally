package main

import (
	"context"
	"os"
	"os/exec"
	"os/signal"
	"syscall"
	"time"
)

// managedProcess owns one child and its single Wait result. Keeping Wait in one
// place avoids zombie processes and lets callers detect early exits.
type managedProcess struct {
	cmd  *exec.Cmd
	done <-chan error
}

func startManaged(cmd *exec.Cmd) (*managedProcess, error) {
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	return &managedProcess{cmd: cmd, done: done}, nil
}

func (p *managedProcess) stop() {
	if p == nil || p.cmd.Process == nil {
		return
	}
	_ = p.cmd.Process.Kill()
	select {
	case <-p.done:
	case <-time.After(2 * time.Second):
	}
}

// runManaged waits for a child, forwards terminal signals to it and stops it
// when the caller's context ends.
func runManaged(ctx context.Context, p *managedProcess, s streams) error {
	signals := make(chan os.Signal, 8)
	signal.Notify(signals, os.Interrupt, syscall.SIGTERM)
	defer signal.Stop(signals)

	done := make(chan struct{})
	defer close(done)
	go func() {
		for {
			select {
			case sig := <-signals:
				_ = p.cmd.Process.Signal(sig)
			case <-ctx.Done():
				p.stop()
				return
			case <-done:
				return
			}
		}
	}()

	select {
	case err := <-p.done:
		return err
	case <-ctx.Done():
		p.stop()
		return ctx.Err()
	}
}
