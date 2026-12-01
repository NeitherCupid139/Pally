// DAG dependencies for tasks (ADR-0009).
//
// The scheduler is the only reader of these edges; this file only stores and
// queries them. A dependency edge never changes a task state by itself —
// admission and failure propagation live in internal/scheduler.
package store

import (
	"database/sql"
	"errors"
	"fmt"
)

// AddTaskDep records parent → child with fanout/join semantics and rejects
// self-dependencies and cycles before writing.
func (s *Store) AddTaskDep(parentID, childID, kind string, now int64) error {
	if parentID == "" || childID == "" {
		return fmt.Errorf("依赖两端不能为空")
	}
	if parentID == childID {
		return fmt.Errorf("自依赖即环")
	}
	if kind != "fanout" && kind != "join" {
		return fmt.Errorf("未知的依赖类型（可用：fanout / join）")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if child, err := s.getTask(childID); err != nil {
		return err
	} else if child.ID == "" {
		return fmt.Errorf("子任务不存在：%s", childID)
	}
	if parent, err := s.getTask(parentID); err != nil {
		return err
	} else if parent.ID == "" {
		return fmt.Errorf("父任务不存在：%s", parentID)
	}
	// A new edge parent→child closes a cycle iff child can already reach
	// parent by following child-as-parent edges.
	frontier := []string{childID}
	seen := map[string]bool{childID: true}
	for len(frontier) > 0 {
		current := frontier[0]
		frontier = frontier[1:]
		if current == parentID {
			return fmt.Errorf("依赖成环：%s → … → %s", parentID, childID)
		}
		rows, err := s.db.Query(`SELECT child_id FROM task_deps WHERE parent_id = ?`, current)
		if err != nil {
			return fmt.Errorf("scan deps: %w", err)
		}
		var next []string
		for rows.Next() {
			var id string
			if err := rows.Scan(&id); err != nil {
				rows.Close()
				return fmt.Errorf("scan dep: %w", err)
			}
			if !seen[id] {
				seen[id] = true
				next = append(next, id)
			}
		}
		err = rows.Err()
		rows.Close()
		if err != nil {
			return fmt.Errorf("scan deps: %w", err)
		}
		frontier = append(frontier, next...)
	}
	if _, err := s.db.Exec(
		`INSERT OR REPLACE INTO task_deps (parent_id,child_id,kind,created_at) VALUES (?,?,?,?)`,
		parentID, childID, kind, now,
	); err != nil {
		return fmt.Errorf("insert dep: %w", err)
	}
	return nil
}

// TaskParents lists a task's parents in stable order.
func (s *Store) TaskParents(taskID string) ([]string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.taskParents(taskID)
}

func (s *Store) taskParents(taskID string) ([]string, error) {
	rows, err := s.db.Query(`SELECT parent_id FROM task_deps WHERE child_id = ? ORDER BY parent_id`, taskID)
	if err != nil {
		return nil, fmt.Errorf("task parents: %w", err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}

// TaskChildren lists a task's children in stable order.
func (s *Store) TaskChildren(taskID string) ([]string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	rows, err := s.db.Query(`SELECT child_id FROM task_deps WHERE parent_id = ? ORDER BY child_id`, taskID)
	if err != nil {
		return nil, fmt.Errorf("task children: %w", err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}

// ListDepChildren lists every task that has at least one parent.
func (s *Store) ListDepChildren() ([]string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	rows, err := s.db.Query(`SELECT DISTINCT child_id FROM task_deps ORDER BY child_id`)
	if err != nil {
		return nil, fmt.Errorf("dep children: %w", err)
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		out = append(out, id)
	}
	return out, rows.Err()
}

// DepsSatisfied reports whether every parent reached a successful terminal
// state. An interrupted parent does not satisfy the dependency: it is not a
// failure either, so the child keeps waiting for a person.
func (s *Store) DepsSatisfied(childID string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	parents, err := s.taskParents(childID)
	if err != nil || len(parents) == 0 {
		return false, err
	}
	for _, id := range parents {
		parent, err := s.getTask(id)
		if err != nil {
			return false, err
		}
		if parent.ID == "" || parent.State != StateSucceeded {
			return false, nil
		}
	}
	return true, nil
}

// LatestRun returns a task's most recent durable run.
func (s *Store) LatestRun(taskID string) (Run, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var run Run
	err := s.db.QueryRow(`SELECT id,task_id,status,created_at,updated_at
		FROM runs WHERE task_id = ? ORDER BY created_at DESC LIMIT 1`, taskID).
		Scan(&run.ID, &run.TaskID, &run.Status, &run.CreatedAt, &run.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return Run{}, nil
	}
	if err != nil {
		return Run{}, fmt.Errorf("latest run: %w", err)
	}
	return run, nil
}

// UpdateTitle changes only a task's title and records no state event.
func (s *Store) UpdateTitle(taskID, title string) (Task, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.db.Exec(`UPDATE tasks SET title = ?, updated_at = ? WHERE id = ?`,
		title, nowMS(), taskID); err != nil {
		return Task{}, fmt.Errorf("update title: %w", err)
	}
	return s.getTask(taskID)
}
