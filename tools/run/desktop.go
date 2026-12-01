package main

import (
	"context"
	"os"
	"path/filepath"
)

func (r runner) desktop(ctx context.Context) error {
	tmp, err := os.MkdirTemp("", "pally-ui-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)

	b := builder{runner: r}
	cliBin := filepath.Join(tmp, exe("pally-cli"))
	uiBin := filepath.Join(tmp, exe("pally-ui"))
	if err := b.build("apps/cli", cliBin, "."); err != nil {
		return err
	}
	if err := b.build("apps/ui", uiBin, "."); err != nil {
		return err
	}

	dataDir := dataDir(r.env)
	cli, err := cliSupervisor{runner: r, bin: cliBin, dataDir: dataDir}.ensure(ctx)
	if err != nil {
		return err
	}
	defer cli.stop()

	ui, err := startManaged(r.command(uiBin, r.env))
	if err != nil {
		return err
	}
	return runManaged(ctx, ui, r.streams)
}
