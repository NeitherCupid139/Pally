// Package approval keeps the record of "has a person approved this exact
// action". It never executes anything.
//
// Binding quadruple (PRD §4.5, ARCHITECTURE §3.2):
// action + resource + normalized-parameters-hash + expiry
//
// Hard rules (NFR-SEC-2):
//   - Changed parameters invalidate the approval (the hash must match).
//   - Expiry invalidates the approval; nothing is trusted forever.
//   - One decision seals a request: a repeated decision returns the first
//     result (idempotent), it never rewrites.
package approval

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"sync"
	"time"

	"pally/backend/internal/policy"
	"pally/backend/internal/store"
)

// Status of an approval request.
type Status string

const (
	StatusPending  Status = "pending"
	StatusApproved Status = "approved"
	StatusDenied   Status = "denied"
	StatusExpired  Status = "expired"
)

// Request is one approval row.
type Request struct {
	ID         string `json:"id"`
	TaskID     string `json:"task_id"`
	Action     string `json:"action"`
	Resource   string `json:"resource"`
	ParamsHash string `json:"params_hash"`
	Risk       string `json:"risk"`
	ExpiresAt  int64  `json:"expires_at"`
	Status     Status `json:"status"`
	Reason     string `json:"reason,omitempty"`
	CreatedAt  int64  `json:"created_at"`
	DecidedAt  int64  `json:"decided_at,omitempty"`
}

// Preview is what a UI may show: no body text, no secrets.
func (r Request) Preview() map[string]any {
	return map[string]any{
		"id":          r.ID,
		"task_id":     r.TaskID,
		"action":      r.Action,
		"resource":    r.Resource,
		"params_hash": r.ParamsHash,
		"risk":        r.Risk,
		"expires_at":  r.ExpiresAt,
		"status":      string(r.Status),
	}
}

// IsExpired reports whether the request has run out at now.
func (r Request) IsExpired(now int64) bool {
	return r.ExpiresAt > 0 && now >= r.ExpiresAt
}

// TTLFor returns the confirmation window of a risk level, in seconds. Higher
// risk means a shorter window: less time hanging around unseen. R0 never
// needs one.
func TTLFor(risk policy.Risk) int64 {
	switch risk {
	case policy.R0:
		return 0
	case policy.R1:
		return 1800
	case policy.R2:
		return 900
	default:
		return 300
	}
}

// ErrNotFound says the approval id is unknown.
var ErrNotFound = errors.New("审批请求不存在")

// ErrHashMismatch says the parameters changed since the request was created.
var ErrHashMismatch = errors.New("参数已变化，该审批失效，必须重新请求")

// Service owns the approvals table and the in-flight wait.
type Service struct {
	mu             sync.Mutex
	db             *sql.DB
	defaultTTLSecs int64
	// decideWake wakes in-flight waiters whenever a decision lands. A waiter
	// also re-polls the store every 500ms, so a decision from another process
	// is still seen.
	decideWake chan struct{}
}

// New opens (or creates) the approvals table in db.
func New(db *sql.DB) (*Service, error) {
	if _, err := db.Exec(`
	CREATE TABLE IF NOT EXISTS approvals (
		id             TEXT PRIMARY KEY,
		task_id        TEXT NOT NULL,
		action         TEXT NOT NULL,
		resource       TEXT NOT NULL,
		params_hash    TEXT NOT NULL,
		risk           TEXT NOT NULL,
		expires_at     INTEGER NOT NULL,
		status         TEXT NOT NULL,
		reason         TEXT,
		created_at     INTEGER NOT NULL,
		decided_at     INTEGER
	);
	CREATE INDEX IF NOT EXISTS idx_approvals_task ON approvals(task_id, status);
	`); err != nil {
		return nil, fmt.Errorf("create approvals table: %w", err)
	}
	return &Service{db: db, defaultTTLSecs: 900, decideWake: make(chan struct{})}, nil
}

// Request creates an approval request. An identical pending binding is reused
// instead of spamming the task with duplicate rows (a rerun's case).
func (s *Service) Request(taskID string, action policy.Action, risk policy.Risk, now int64) (Request, error) {
	paramsHash := action.ParametersHash()
	if existing, err := s.findPending(taskID, action, paramsHash, now); err != nil {
		return Request{}, err
	} else if existing != nil {
		return *existing, nil
	}
	ttl := TTLFor(risk)
	var expiresAt int64
	if ttl > 0 {
		expiresAt = now + ttl*1000
	}
	req := Request{
		ID:         store.NewID(),
		TaskID:     taskID,
		Action:     action.Action,
		Resource:   action.Resource,
		ParamsHash: paramsHash,
		Risk:       string(risk),
		ExpiresAt:  expiresAt,
		Status:     StatusPending,
		CreatedAt:  now,
	}
	if _, err := s.db.Exec(
		`INSERT INTO approvals (id,task_id,action,resource,params_hash,risk,expires_at,status,reason,created_at,decided_at)
		 VALUES (?,?,?,?,?,?,?,?,?,?,NULL)`,
		req.ID, req.TaskID, req.Action, req.Resource, req.ParamsHash, req.Risk,
		req.ExpiresAt, string(req.Status), nil, req.CreatedAt,
	); err != nil {
		return Request{}, fmt.Errorf("insert approval: %w", err)
	}
	return req, nil
}

func (s *Service) findPending(taskID string, action policy.Action, paramsHash string, now int64) (*Request, error) {
	row := s.db.QueryRow(
		`SELECT id,task_id,action,resource,params_hash,risk,expires_at,status,reason,created_at,decided_at
		 FROM approvals
		 WHERE task_id = ? AND action = ? AND resource = ? AND params_hash = ?
		   AND status = 'pending' AND (expires_at = 0 OR expires_at > ?)
		 LIMIT 1`,
		taskID, action.Action, action.Resource, paramsHash, now,
	)
	req, err := scanRequest(row)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("find pending approval: %w", err)
	}
	return &req, nil
}

// Get reads one request.
func (s *Service) Get(id string) (Request, error) {
	row := s.db.QueryRow(
		`SELECT id,task_id,action,resource,params_hash,risk,expires_at,status,reason,created_at,decided_at
		 FROM approvals WHERE id = ?`, id)
	req, err := scanRequest(row)
	if errors.Is(err, sql.ErrNoRows) {
		return Request{}, ErrNotFound
	}
	if err != nil {
		return Request{}, fmt.Errorf("get approval: %w", err)
	}
	return req, nil
}

// Pending lists a task's undecided requests.
func (s *Service) Pending(taskID string) ([]Request, error) {
	rows, err := s.db.Query(
		`SELECT id,task_id,action,resource,params_hash,risk,expires_at,status,reason,created_at,decided_at
		 FROM approvals WHERE task_id = ? AND status = 'pending' ORDER BY created_at DESC`, taskID)
	if err != nil {
		return nil, fmt.Errorf("list pending approvals: %w", err)
	}
	defer rows.Close()
	var out []Request
	for rows.Next() {
		req, err := scanRequest(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, req)
	}
	return out, rows.Err()
}

// PendingAll lists every pending approval across tasks.
func (s *Service) PendingAll() ([]Request, error) {
	rows, err := s.db.Query(
		`SELECT id,task_id,action,resource,params_hash,risk,expires_at,status,reason,created_at,decided_at
		 FROM approvals WHERE status = 'pending' ORDER BY created_at DESC`)
	if err != nil {
		return nil, fmt.Errorf("list pending approvals: %w", err)
	}
	defer rows.Close()
	var out []Request
	for rows.Next() {
		req, err := scanRequest(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, req)
	}
	return out, rows.Err()
}

// Approve approves with the current action: the parameters must not have
// changed since the request.
func (s *Service) Approve(id string, action policy.Action, now int64) (Request, error) {
	return s.decide(id, action.ParametersHash(), true, "", now)
}

// ApproveWithHash approves with a caller-held hash (an IPC client's case).
func (s *Service) ApproveWithHash(id, paramsHash string, now int64) (Request, error) {
	return s.decide(id, paramsHash, true, "", now)
}

// Deny rejects the request.
func (s *Service) Deny(id, reason string, now int64) (Request, error) {
	return s.decide(id, "", false, reason, now)
}

// decide records one decision. Idempotent: a decided request returns its
// first verdict and is never rewritten.
func (s *Service) decide(id, expectedHash string, approved bool, reason string, now int64) (Request, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	req, err := s.Get(id)
	if err != nil {
		return Request{}, err
	}
	if req.Status != StatusPending {
		return req, nil
	}
	if req.IsExpired(now) {
		return s.markExpired(req, now)
	}
	if approved {
		if expectedHash != "" && expectedHash != req.ParamsHash {
			return Request{}, fmt.Errorf("%w（%s != %s）", ErrHashMismatch, short(expectedHash), short(req.ParamsHash))
		}
		req.Status = StatusApproved
	} else {
		req.Status = StatusDenied
	}
	req.DecidedAt = now
	req.Reason = reason
	if _, err := s.db.Exec(
		"UPDATE approvals SET status = ?, reason = ?, decided_at = ? WHERE id = ? AND status = 'pending'",
		string(req.Status), nullString(req.Reason), now, id,
	); err != nil {
		return Request{}, fmt.Errorf("decide approval: %w", err)
	}
	s.wake()
	return req, nil
}

// markExpired seals an undecided request as expired.
func (s *Service) markExpired(req Request, now int64) (Request, error) {
	req.Status = StatusExpired
	req.DecidedAt = now
	req.Reason = "已过期"
	if _, err := s.db.Exec(
		"UPDATE approvals SET status = ?, reason = ?, decided_at = ? WHERE id = ? AND status = 'pending'",
		string(StatusExpired), req.Reason, now, req.ID,
	); err != nil {
		return Request{}, fmt.Errorf("expire approval: %w", err)
	}
	s.wake()
	return req, nil
}

// WaitDecided blocks until the request is decided or expires. The wake source
// is this process's decide(); a 500ms store re-poll also catches a decision
// made by another process.
func (s *Service) WaitDecided(ctx context.Context, id string) (Request, error) {
	for {
		req, err := s.Get(id)
		if err != nil {
			return Request{}, err
		}
		if req.Status != StatusPending {
			return req, nil
		}
		now := policy.NowMS()
		if req.IsExpired(now) {
			s.mu.Lock()
			marked, markErr := s.markExpired(req, now)
			s.mu.Unlock()
			if markErr != nil {
				return Request{}, markErr
			}
			return marked, nil
		}
		timer := time.NewTimer(500 * time.Millisecond)
		if req.ExpiresAt > 0 {
			if remain := req.ExpiresAt - now; remain < 500 {
				if remain <= 0 {
					timer.Stop()
					continue // the window has passed; the next pass marks it expired
				}
				timer.Reset(time.Duration(remain) * time.Millisecond)
			}
		}
		select {
		case <-ctx.Done():
			timer.Stop()
			return Request{}, ctx.Err()
		case <-s.decideWake:
			timer.Stop()
		case <-timer.C:
		}
	}
}

func (s *Service) wake() {
	select {
	case s.decideWake <- struct{}{}:
	default:
	}
}

// SweepExpired seals every pending request whose window has passed. Run once
// at startup.
func (s *Service) SweepExpired(now int64) (int64, error) {
	res, err := s.db.Exec(
		`UPDATE approvals SET status = ?, reason = ?, decided_at = ?
		 WHERE status = 'pending' AND expires_at > 0 AND expires_at <= ?`,
		string(StatusExpired), "已过期（未在窗口内决定）", now, now,
	)
	if err != nil {
		return 0, fmt.Errorf("sweep expired approvals: %w", err)
	}
	n, _ := res.RowsAffected()
	if n > 0 {
		s.wake()
	}
	return n, nil
}

func scanRequest(row interface{ Scan(...any) error }) (Request, error) {
	var (
		r         Request
		reason    sql.NullString
		decidedAt sql.NullInt64
	)
	if err := row.Scan(&r.ID, &r.TaskID, &r.Action, &r.Resource, &r.ParamsHash, &r.Risk,
		&r.ExpiresAt, &r.Status, &reason, &r.CreatedAt, &decidedAt); err != nil {
		return Request{}, err
	}
	r.Reason = reason.String
	r.DecidedAt = decidedAt.Int64
	return r, nil
}

func nullString(v string) any {
	if v == "" {
		return nil
	}
	return v
}

func short(hash string) string {
	if len(hash) > 12 {
		return hash[:12]
	}
	return hash
}
