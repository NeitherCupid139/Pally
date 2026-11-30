// Package schedules runs persisted cron definitions. It deliberately reuses
// github.com/robfig/cron/v3 for spec parsing instead of reimplementing cron.
// A tick only creates a task; the task still goes through the normal state
// machine, policy and tool gates.
package schedules

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/robfig/cron/v3"

	"pally/backend/internal/store"
)

var parser = cron.NewParser(cron.Minute | cron.Hour | cron.Dom | cron.Month | cron.Dow)

// Validate checks a five-field local-time cron expression.
func Validate(expr string) error {
	if _, err := parser.Parse(expr); err != nil {
		return fmt.Errorf("Cron 表达式非法：%w", err)
	}
	return nil
}

// Next returns the next fire time after now, in epoch milliseconds.
func Next(expr string, now int64) (int64, error) {
	schedule, err := parser.Parse(expr)
	if err != nil {
		return 0, fmt.Errorf("Cron 表达式非法：%w", err)
	}
	return schedule.Next(time.UnixMilli(now)).UnixMilli(), nil
}

// Fire creates one task for a due schedule. The returned task id is stored
// back on the schedule row by the runner.
type Fire func(sc store.Schedule) (string, error)

// Runner polls scheduled_tasks and fires due entries.
type Runner struct {
	store *store.Store
	fire  Fire
	now   func() int64
}

func New(st *store.Store, fire Fire) *Runner {
	return &Runner{store: st, fire: fire, now: func() int64 { return time.Now().UnixMilli() }}
}

// Start runs until ctx is cancelled. One-minute ticker is enough for a
// five-field cron; a due entry fires at most once per process because its
// next_run_at advances before the task starts.
func (r *Runner) Start(ctx context.Context) {
	ticker := time.NewTicker(30 * time.Second)
	defer ticker.Stop()
	r.Tick()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			r.Tick()
		}
	}
}

// Tick fires every enabled schedule whose next_run_at is due.
func (r *Runner) Tick() {
	rows, err := r.store.ScheduleList()
	if err != nil {
		log.Printf("schedules: list: %v", err)
		return
	}
	now := r.now()
	for _, sc := range rows {
		if !sc.Enabled {
			continue
		}
		if sc.NextRunAt <= 0 {
			next, err := Next(sc.CronExpr, now)
			if err != nil {
				log.Printf("schedules: %s: %v", sc.ID, err)
				continue
			}
			if err := r.store.ScheduleMarkRun(sc.ID, "", next, now); err != nil {
				log.Printf("schedules: %s: %v", sc.ID, err)
			}
			continue
		}
		if sc.NextRunAt > now {
			continue
		}
		next, err := Next(sc.CronExpr, now)
		if err != nil {
			log.Printf("schedules: %s: %v", sc.ID, err)
			continue
		}
		taskID, err := r.fire(sc)
		if err != nil {
			log.Printf("schedules: %s fire: %v", sc.ID, err)
			// Keep the original next time so a transient failure is retried on
			// the next tick rather than silently skipped.
			continue
		}
		if err := r.store.ScheduleMarkRun(sc.ID, taskID, next, now); err != nil {
			log.Printf("schedules: %s mark: %v", sc.ID, err)
		}
	}
}
