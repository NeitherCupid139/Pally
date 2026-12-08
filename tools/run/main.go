package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"os/signal"
	"syscall"
)

// streams keeps command I/O explicit instead of reaching for os.Std* everywhere.
type streams struct {
	in     io.Reader
	out    io.Writer
	errOut io.Writer
}

// runner owns the shared, read-only context of one invocation.
type runner struct {
	root    string
	env     []string
	streams streams
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if err := run(ctx, os.Args[1:], standardStreams()); err != nil {
		if errors.Is(err, context.Canceled) {
			return
		}
		var exit *exec.ExitError
		if errors.As(err, &exit) {
			os.Exit(exit.ExitCode())
		}
		fmt.Fprintln(os.Stderr, "run:", err)
		os.Exit(1)
	}
}

func standardStreams() streams {
	return streams{in: os.Stdin, out: os.Stdout, errOut: os.Stderr}
}

func run(ctx context.Context, args []string, s streams) error {
	if len(args) == 0 || args[0] != "desktop" {
		usage(s.errOut)
		return errors.New("expected: go tool run desktop")
	}
	if len(args) != 1 {
		return errors.New("desktop takes no arguments")
	}
	root, err := repoRoot()
	if err != nil {
		return err
	}
	return (runner{root: root, env: os.Environ(), streams: s}).desktop(ctx)
}

func usage(w io.Writer) {
	fmt.Fprintln(w, "usage: go tool run desktop")
}
