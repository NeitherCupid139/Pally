// Command pally is the terminal front end of the local CLI (ADR-0050).
// It shares every business service with the local CLI service binary; no
// logic lives here.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"

	"github.com/spf13/cobra"

	"pally/cli/internal/local"
	"pally/cli/internal/policy"
	"pally/cli/internal/tasks"
)

func main() {
	if err := root().Execute(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

var (
	dataDir string
	workDir string
	modelID string
	offline bool
)

func root() *cobra.Command {
	cmd := &cobra.Command{
		Use:           "pally",
		Short:         "Pally local CLI — terminal client",
		SilenceUsage:  true,
		SilenceErrors: true,
	}
	cmd.PersistentFlags().StringVar(&dataDir, "data-dir", "", "data directory (default ~/.pally-go)")
	cmd.PersistentFlags().StringVar(&workDir, "work-dir", "", "workspace root")
	cmd.PersistentFlags().StringVar(&modelID, "model", "", "model id")
	cmd.PersistentFlags().BoolVar(&offline, "offline", false, "deterministic faux provider")

	cmd.AddCommand(runCmd(), taskCmd(), approvalCmd(), auditCmd(), policyCmd(), portCmd())
	return cmd
}

func open() (*local.Backend, func(), error) {
	b, err := local.New(local.Options{DataDir: dataDir, WorkDir: workDir, ModelID: modelID, Offline: offline})
	if err != nil {
		return nil, nil, err
	}
	return b, func() { b.Close() }, nil
}

func printJSON(v any) error {
	enc := json.NewEncoder(os.Stdout)
	enc.SetIndent("", "  ")
	return enc.Encode(v)
}

func emit(v any, err error) error {
	if err != nil {
		return err
	}
	return printJSON(v)
}

func runCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "run <prompt>",
		Short: "Run one task in the terminal",
		Args:  cobra.MinimumNArgs(1),
		RunE: func(_ *cobra.Command, args []string) error {
			b, closeFn, err := open()
			if err != nil {
				return err
			}
			defer closeFn()
			task, err := b.Tasks.Create(joinArgs(args), "")
			if err != nil {
				return err
			}
			done, err := b.Tasks.Run(context.Background(), task.ID, func(ev tasks.Event) {
				if ev.Kind == "delta" {
					fmt.Print(ev.Text)
				}
			})
			if err != nil {
				return err
			}
			fmt.Println()
			return printJSON(done)
		},
	}
}

func taskCmd() *cobra.Command {
	cmd := &cobra.Command{Use: "task", Short: "Inspect and control tasks"}
	cmd.AddCommand(
		&cobra.Command{Use: "list", RunE: func(_ *cobra.Command, _ []string) error {
			b, done, err := open()
			if err != nil {
				return err
			}
			defer done()
			rows, err := b.Tasks.List(100)
			if err != nil {
				return err
			}
			return printJSON(rows)
		}},
		&cobra.Command{Use: "show <id>", Args: cobra.ExactArgs(1), RunE: func(_ *cobra.Command, args []string) error {
			b, done, err := open()
			if err != nil {
				return err
			}
			defer done()
			return emit(b.Tasks.Get(args[0]))
		}},
		&cobra.Command{Use: "cancel <id>", Args: cobra.ExactArgs(1), RunE: func(_ *cobra.Command, args []string) error {
			b, done, err := open()
			if err != nil {
				return err
			}
			defer done()
			task, err := b.Tasks.Cancel(args[0])
			if err != nil {
				return err
			}
			return printJSON(task)
		}},
		&cobra.Command{Use: "resume <id>", Args: cobra.ExactArgs(1), RunE: func(_ *cobra.Command, args []string) error {
			b, done, err := open()
			if err != nil {
				return err
			}
			defer done()
			task, err := b.Tasks.Resume(args[0])
			if err != nil {
				return err
			}
			return printJSON(task)
		}},
		&cobra.Command{Use: "abandon <id>", Args: cobra.ExactArgs(1), RunE: func(_ *cobra.Command, args []string) error {
			b, done, err := open()
			if err != nil {
				return err
			}
			defer done()
			task, err := b.Tasks.Abandon(args[0])
			if err != nil {
				return err
			}
			return printJSON(task)
		}},
		&cobra.Command{Use: "graph <id>", Args: cobra.ExactArgs(1), RunE: func(_ *cobra.Command, args []string) error {
			b, done, err := open()
			if err != nil {
				return err
			}
			defer done()
			return emit(b.Tasks.Graph(args[0]))
		}},
	)
	return cmd
}

func approvalCmd() *cobra.Command {
	cmd := &cobra.Command{Use: "approval", Short: "Approve or deny pending actions"}
	cmd.AddCommand(
		&cobra.Command{Use: "list [task_id]", RunE: func(_ *cobra.Command, args []string) error {
			b, done, err := open()
			if err != nil {
				return err
			}
			defer done()
			if len(args) > 0 {
				return emit(b.Tasks.Approvals().Pending(args[0]))
			}
			return emit(b.Tasks.Approvals().PendingAll())
		}},
		&cobra.Command{Use: "approve <id> <hash>", Args: cobra.ExactArgs(2), RunE: func(_ *cobra.Command, args []string) error {
			b, done, err := open()
			if err != nil {
				return err
			}
			defer done()
			return emit(b.Tasks.ApproveAndResume(args[0], args[1]))
		}},
		&cobra.Command{Use: "deny <id> [reason]", Args: cobra.RangeArgs(1, 2), RunE: func(_ *cobra.Command, args []string) error {
			b, done, err := open()
			if err != nil {
				return err
			}
			defer done()
			reason := "denied by operator"
			if len(args) > 1 {
				reason = args[1]
			}
			return emit(b.Tasks.RejectApproval(args[0], reason))
		}},
	)
	return cmd
}

func auditCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "audit [task_id]",
		Short: "Print the audit event stream",
		RunE: func(_ *cobra.Command, args []string) error {
			b, done, err := open()
			if err != nil {
				return err
			}
			defer done()
			if len(args) > 0 {
				events, err := b.Store.Events(args[0], 0, 500)
				if err != nil {
					return err
				}
				return printJSON(events)
			}
			events, err := b.Store.AllEvents(500)
			if err != nil {
				return err
			}
			return printJSON(events)
		},
	}
}

func policyCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "policy test <action> [resource]",
		Short: "Evaluate a policy decision without executing it",
		Args:  cobra.RangeArgs(1, 2),
		RunE: func(_ *cobra.Command, args []string) error {
			b, done, err := open()
			if err != nil {
				return err
			}
			defer done()
			resource := ""
			if len(args) > 1 {
				resource = args[1]
			}
			decision := b.Policy.Evaluate(policy.Action{Action: args[0], Resource: resource}, policy.NowMS())
			return printJSON(decision)
		},
	}
}

func portCmd() *cobra.Command {
	cmd := &cobra.Command{Use: "port", Short: "Export or import portable backend data"}
	cmd.AddCommand(
		&cobra.Command{Use: "export <source.db> <out.json>", Args: cobra.ExactArgs(2), RunE: func(_ *cobra.Command, args []string) error {
			return local.Export(args[0], args[1])
		}},
		&cobra.Command{Use: "import <in.json>", Args: cobra.ExactArgs(1), RunE: func(_ *cobra.Command, args []string) error {
			b, done, err := open()
			if err != nil {
				return err
			}
			defer done()
			n, err := local.Import(b.Store.DB(), args[0])
			if err != nil {
				return err
			}
			fmt.Printf("imported %d rows\n", n)
			return nil
		}},
	)
	return cmd
}

func joinArgs(args []string) string {
	out := ""
	for i, arg := range args {
		if i > 0 {
			out += " "
		}
		out += arg
	}
	return out
}
