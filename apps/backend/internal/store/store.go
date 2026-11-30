// Package store is the Go backend's SQLite storage: schema, migrations, the
// task row, the task-event log and the task state machine.
//
// The contract is DATA_MODEL.md — this file follows it rather than inventing
// a second schema. Rules kept from that document:
//
//   - Migrations are append-only; the version is the array position.
//   - Only unapplied scripts run; PRAGMA user_version records the position.
//   - Forward compatible: an unknown task state is an error, never a silent
//     downgrade.
//   - All timestamps are Unix epoch milliseconds.
//   - Events carry no body text by default (NFR-PRIV-1).
package store

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	_ "modernc.org/sqlite" // pure-Go driver: no cgo, so the binary stays static
)

// ---------------------------------------------------------------------------
// Task state (the state machine's only source of truth)
// ---------------------------------------------------------------------------

// State is a task state. The set and the legal transitions are PRD §4.4's;
// they are implemented once here and nowhere else.
type State string

const (
	StateQueued          State = "queued"
	StateRunning         State = "running"
	StateWaitingApproval State = "waiting_approval"
	StateSucceeded       State = "succeeded"
	StateFailed          State = "failed"
	StateCancelled       State = "cancelled"
	StateTimedOut        State = "timed_out"
	StateRejected        State = "rejected"
	StateInterrupted     State = "interrupted"
)

// ParseState reads a state. An unknown value is an error, never a default.
func ParseState(s string) (State, error) {
	switch State(s) {
	case StateQueued, StateRunning, StateWaitingApproval, StateSucceeded,
		StateFailed, StateCancelled, StateTimedOut, StateRejected, StateInterrupted:
		return State(s), nil
	default:
		return "", fmt.Errorf("未知任务状态：%s", s)
	}
}

// IsTerminal reports whether the task stops here.
func (s State) IsTerminal() bool {
	switch s {
	case StateSucceeded, StateFailed, StateCancelled, StateTimedOut, StateRejected:
		return true
	default:
		return false
	}
}

// NeedsHuman reports whether the task waits for a person (the UI's "needs you").
func (s State) NeedsHuman() bool {
	return s == StateWaitingApproval || s == StateInterrupted
}

// CanTransitionTo reports whether next is a legal successor of s. The table is
// the single truth; no other place may spell it out again.
func (s State) CanTransitionTo(next State) bool {
	if s == next {
		return false
	}
	switch s {
	case StateQueued:
		return next == StateRunning || next == StateTimedOut || next == StateCancelled || next == StateFailed
	case StateRunning:
		return next == StateWaitingApproval || next == StateSucceeded || next == StateFailed ||
			next == StateCancelled || next == StateTimedOut || next == StateInterrupted
	case StateWaitingApproval:
		return next == StateRunning || next == StateRejected || next == StateCancelled || next == StateInterrupted
	case StateInterrupted:
		return next == StateRunning || next == StateCancelled || next == StateFailed
	default:
		// Terminal states have no successor.
		return false
	}
}

// Transition validates the move and returns the next state.
func (s State) Transition(next State, taskID string) (State, error) {
	if !s.CanTransitionTo(next) {
		return "", fmt.Errorf("非法状态转移：%s（%s → %s）", taskID, s, next)
	}
	return next, nil
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

// EventSchemaVersion is the row-level payload contract version.
const EventSchemaVersion = 1

// Event is one entry of the task-event log. The payload is the contract; the
// kind column exists for querying by type.
type Event struct {
	EventID       string          `json:"event_id"`
	TaskID        string          `json:"task_id"`
	Seq           int64           `json:"seq"`
	Kind          string          `json:"kind"`
	Payload       json.RawMessage `json:"payload"`
	SchemaVersion int             `json:"schema_version"`
	CreatedAt     int64           `json:"created_at"`
}

// Event kinds. The names are stable: they are the DB column and the audit
// contract, so they are only ever added to.
const (
	KindTaskCreated          = "task_created"
	KindStateChanged         = "state_changed"
	KindPolicyEvaluated      = "policy_evaluated"
	KindApprovalRequested    = "approval_requested"
	KindApprovalDecided      = "approval_decided"
	KindToolStarted          = "tool_started"
	KindToolFinished         = "tool_finished"
	KindAgentMessage         = "agent_message"
	KindNote                 = "note"
	KindDependencyPropagated = "dependency_propagated"
)

// Payload of a state change.
type stateChangedPayload struct {
	Type string `json:"type"`
	From State  `json:"from"`
	To   State  `json:"to"`
}

// Payload of an agent message: a preview, never the full body.
type agentMessagePayload struct {
	Type    string `json:"type"`
	Role    string `json:"role"`
	Preview string `json:"preview"`
}

// Payload of a free note.
type notePayload struct {
	Type string `json:"type"`
	Text string `json:"text"`
}

// ---------------------------------------------------------------------------
// Task
// ---------------------------------------------------------------------------

// Task is a row of the tasks table.
type Task struct {
	ID           string `json:"id"`
	Title        string `json:"title"`
	Prompt       string `json:"prompt"`
	State        State  `json:"state"`
	Seq          int64  `json:"seq"`
	StepSeq      int64  `json:"step_seq"`
	SessionID    string `json:"session_id,omitempty"`
	LastError    string `json:"last_error,omitempty"`
	Result       string `json:"result,omitempty"`
	BotID        string `json:"bot_id,omitempty"`
	WorkDir      string `json:"work_dir,omitempty"`
	ModelProfile string `json:"model_profile,omitempty"`
	ProjectID    string `json:"project_id,omitempty"`
	CreatedAt    int64  `json:"created_at"`
	UpdatedAt    int64  `json:"updated_at"`
}

// NeedsHuman reports whether the task waits for a person.
func (t Task) NeedsHuman() bool { return t.State.NeedsHuman() }

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

// Store is the SQLite-backed storage. It is safe for concurrent use.
type Store struct {
	mu   sync.Mutex
	db   *sql.DB
	path string
}

// dataDir is the directory holding the database and the file-backed config
// (skills.json / mcp.json). It is the database file's parent directory.
func (s *Store) dataDir() string { return filepath.Dir(s.path) }

// migrations are append-only. The version is the position (1-based).
var migrations = []string{
	// v1: tasks and their event log.
	`
	CREATE TABLE IF NOT EXISTS tasks (
		id            TEXT PRIMARY KEY,
		title         TEXT NOT NULL,
		prompt        TEXT NOT NULL,
		state         TEXT NOT NULL,
		seq           INTEGER NOT NULL DEFAULT 0,
		step_seq      INTEGER NOT NULL DEFAULT 0,
		session_id    TEXT,
		last_error    TEXT,
		created_at    INTEGER NOT NULL,
		updated_at    INTEGER NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON tasks(created_at DESC);
	CREATE TABLE IF NOT EXISTS task_events (
		event_id       TEXT PRIMARY KEY,
		task_id        TEXT NOT NULL,
		seq            INTEGER NOT NULL,
		kind           TEXT NOT NULL,
		payload        TEXT NOT NULL,
		schema_version INTEGER NOT NULL,
		created_at     INTEGER NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_events_task_seq ON task_events(task_id, seq);
	`,
	// v2: the task's produced output. Appended as its own migration (never by
	// editing the v1 statement): a database past v1 would otherwise miss the
	// column.
	`
	ALTER TABLE tasks ADD COLUMN result TEXT;
	`,
	// v3: durable runs, steps and idempotency (DATA_MODEL §Run/Step，Rust 版 v30 的同构
	// 最小子集). A step is prepared before dispatch, dispatched while running;
	// an unknown result of a non-retryable action goes uncertain and blocks the
	// run. The idempotency table stores confirmed results keyed by the step key.
	`
	CREATE TABLE IF NOT EXISTS runs (
		id            TEXT PRIMARY KEY,
		task_id       TEXT NOT NULL,
		status        TEXT NOT NULL,
		created_at    INTEGER NOT NULL,
		updated_at    INTEGER NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_runs_task_created ON runs(task_id, created_at DESC);
	CREATE INDEX IF NOT EXISTS idx_runs_status ON runs(status, updated_at DESC);
	CREATE TABLE IF NOT EXISTS run_steps (
		id              TEXT PRIMARY KEY,
		run_id          TEXT NOT NULL,
		action          TEXT NOT NULL,
		action_type     TEXT NOT NULL,
		status          TEXT NOT NULL,
		attempts        INTEGER NOT NULL DEFAULT 1,
		idempotency_key TEXT NOT NULL UNIQUE,
		params_hash     TEXT NOT NULL,
		created_at      INTEGER NOT NULL,
		updated_at      INTEGER NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_run_steps_run_created ON run_steps(run_id, created_at);
	CREATE TABLE IF NOT EXISTS idempotency (
		key        TEXT PRIMARY KEY,
		tool       TEXT NOT NULL,
		result     TEXT NOT NULL,
		created_at INTEGER NOT NULL
	);
	`,
	// v4: assistant souls and per-call usage (Rust 版 souls / usage_records 的同构子集).
	// A soul is one bot's persona draft; usage rows carry only numbers, never
	// prompt or reply text (NFR-PRIV-1).
	`
	CREATE TABLE IF NOT EXISTS souls (
		bot_id     TEXT PRIMARY KEY,
		content    TEXT NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE TABLE IF NOT EXISTS usage_records (
		id            TEXT PRIMARY KEY,
		task_id       TEXT NOT NULL,
		created_at    INTEGER NOT NULL,
		provider      TEXT NOT NULL,
		model         TEXT NOT NULL,
		input_tokens  INTEGER NOT NULL,
		output_tokens INTEGER NOT NULL,
		cache_read    INTEGER NOT NULL,
		cache_write   INTEGER NOT NULL,
		total_tokens  INTEGER NOT NULL,
		cost_usd      REAL NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_usage_created ON usage_records(created_at DESC);
	CREATE INDEX IF NOT EXISTS idx_usage_task_created ON usage_records(task_id, created_at DESC);
	`,
	// v5: memories, schedules, agent registration and a small prefs store
	// (Rust 版 memories / scheduled_tasks / agents / 通知设置的子集).
	`
	CREATE TABLE IF NOT EXISTS memories (
		id              TEXT PRIMARY KEY,
		content         TEXT NOT NULL,
		agent_id        TEXT NOT NULL DEFAULT 'legacy_shared',
		source          TEXT NOT NULL DEFAULT 'legacy/unknown',
		source_task_id  TEXT,
		created_at      INTEGER NOT NULL,
		updated_at      INTEGER NOT NULL,
		last_accessed   INTEGER,
		expires_at      INTEGER,
		invalid_at      INTEGER
	);
	CREATE INDEX IF NOT EXISTS idx_memories_agent_updated ON memories(agent_id, updated_at DESC);
	CREATE TABLE IF NOT EXISTS scheduled_tasks (
		id           TEXT PRIMARY KEY,
		title        TEXT NOT NULL,
		prompt       TEXT NOT NULL,
		bot_id       TEXT,
		cron_expr    TEXT NOT NULL,
		enabled      INTEGER NOT NULL DEFAULT 1,
		next_run_at  INTEGER,
		last_run_at  INTEGER,
		last_task_id TEXT,
		created_at   INTEGER NOT NULL,
		updated_at   INTEGER NOT NULL
	);
	CREATE TABLE IF NOT EXISTS agents (
		agent_id   TEXT PRIMARY KEY,
		name       TEXT NOT NULL,
		created_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE TABLE IF NOT EXISTS prefs (
		key   TEXT PRIMARY KEY,
		value TEXT NOT NULL
	);
	CREATE TABLE IF NOT EXISTS chat_messages (
		seq        INTEGER PRIMARY KEY AUTOINCREMENT,
		bot_id     TEXT NOT NULL,
		role       TEXT NOT NULL,
		text       TEXT NOT NULL,
		task_id    TEXT,
		created_at INTEGER NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_chat_bot ON chat_messages(bot_id, seq);
	`,
	// v6: per-assistant workspace binding (Rust 版 agents.work_dir 的同构列).
	`
	ALTER TABLE agents ADD COLUMN work_dir TEXT;
	`,
	// v7: model profiles (Rust 版 model_profiles 的同构表). Keys stay in the
	// OS keychain and are not part of this table.
	`
	CREATE TABLE IF NOT EXISTS model_profiles (
		id             TEXT PRIMARY KEY,
		provider       TEXT NOT NULL,
		model          TEXT NOT NULL,
		base_url       TEXT,
		label          TEXT,
		context_window INTEGER,
		created_at     INTEGER NOT NULL
	);
	`,
	// v8: collaboration groups, messages, assignments and events (Rust 版
	// collab_* 的同构子集；预览与附件暂不移植).
	`
	CREATE TABLE IF NOT EXISTS collab_groups (
		id              TEXT PRIMARY KEY,
		owner_user_id   TEXT NOT NULL,
		title           TEXT NOT NULL,
		revision        INTEGER NOT NULL DEFAULT 1,
		idempotency_key TEXT NOT NULL,
		created_at      INTEGER NOT NULL,
		updated_at      INTEGER NOT NULL,
		UNIQUE(owner_user_id, idempotency_key)
	);
	CREATE TABLE IF NOT EXISTS collab_group_members (
		group_id   TEXT NOT NULL,
		actor_type TEXT NOT NULL,
		actor_id   TEXT NOT NULL,
		role       TEXT NOT NULL,
		status     TEXT NOT NULL DEFAULT 'active',
		created_at INTEGER NOT NULL,
		PRIMARY KEY(group_id, actor_type, actor_id)
	);
	CREATE TABLE IF NOT EXISTS collab_messages (
		id              TEXT PRIMARY KEY,
		group_id        TEXT NOT NULL,
		sequence        INTEGER NOT NULL,
		sender_type     TEXT NOT NULL,
		sender_id       TEXT NOT NULL,
		body            TEXT NOT NULL,
		idempotency_key TEXT NOT NULL,
		created_at      INTEGER NOT NULL,
		UNIQUE(group_id, sequence),
		UNIQUE(group_id, idempotency_key)
	);
	CREATE TABLE IF NOT EXISTS collab_assignments (
		id              TEXT PRIMARY KEY,
		group_id        TEXT NOT NULL,
		created_by      TEXT NOT NULL,
		assignee_agent  TEXT NOT NULL,
		title           TEXT NOT NULL,
		status          TEXT NOT NULL,
		task_id         TEXT,
		idempotency_key TEXT NOT NULL,
		created_at      INTEGER NOT NULL,
		updated_at      INTEGER NOT NULL,
		UNIQUE(group_id, idempotency_key)
	);
	CREATE TABLE IF NOT EXISTS collab_events (
		sequence   INTEGER PRIMARY KEY AUTOINCREMENT,
		group_id   TEXT NOT NULL,
		event_type TEXT NOT NULL,
		payload    TEXT NOT NULL,
		created_at INTEGER NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_collab_events_group_seq ON collab_events(group_id, sequence);
	CREATE TABLE IF NOT EXISTS collab_previews (
		id                     TEXT PRIMARY KEY,
		group_id               TEXT NOT NULL,
		owner_user_id          TEXT NOT NULL,
		recipient_agent_id     TEXT NOT NULL,
		items_json             TEXT NOT NULL,
		effective_actions_json TEXT NOT NULL,
		denied_actions_json    TEXT NOT NULL,
		access_mode            TEXT NOT NULL,
		state                  TEXT NOT NULL,
		expires_at             INTEGER NOT NULL,
		created_at             INTEGER NOT NULL
	);
	`,
	// v9: federation read surface (peers / rules / inbox). Delivery and the
	// encrypted outbox are not ported; these tables back the read-only views.
	`
	CREATE TABLE IF NOT EXISTS federation_peers (
		device_id      TEXT PRIMARY KEY,
		public_key_b64 TEXT NOT NULL,
		added_at       INTEGER NOT NULL,
		revoked_at     INTEGER,
		enc_key_b64    TEXT
	);
	CREATE TABLE IF NOT EXISTS federation_inbox (
		message_id  TEXT PRIMARY KEY,
		sender      TEXT NOT NULL,
		received_at INTEGER NOT NULL,
		expires_at  INTEGER NOT NULL,
		fields      TEXT NOT NULL,
		read_at     INTEGER
	);
	CREATE TABLE IF NOT EXISTS federation_rules (
		id         TEXT PRIMARY KEY,
		peer       TEXT NOT NULL,
		fields     TEXT NOT NULL,
		mode       TEXT NOT NULL,
		created_at INTEGER NOT NULL,
		expires_at INTEGER NOT NULL,
		revoked_at INTEGER
	);
	CREATE TABLE IF NOT EXISTS federation_seen (
		message_id TEXT PRIMARY KEY,
		seen_at    INTEGER NOT NULL
	);
	`,
	// v10: projects (personal workspace) and proactive suggestions.
	`
	CREATE TABLE IF NOT EXISTS projects (
		id          TEXT PRIMARY KEY,
		name        TEXT NOT NULL,
		root_dir    TEXT NOT NULL,
		created_at  INTEGER NOT NULL,
		updated_at  INTEGER NOT NULL,
		archived_at INTEGER
	);
	CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_name ON projects(name);
	CREATE TABLE IF NOT EXISTS project_docs (
		id         TEXT PRIMARY KEY,
		project_id TEXT NOT NULL,
		title      TEXT NOT NULL,
		body       TEXT NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE UNIQUE INDEX IF NOT EXISTS idx_project_docs_title ON project_docs(project_id, title);
	CREATE TABLE IF NOT EXISTS suggestions (
		id         TEXT PRIMARY KEY,
		source     TEXT NOT NULL,
		title      TEXT NOT NULL,
		detail     TEXT NOT NULL,
		risk       TEXT NOT NULL,
		reason     TEXT NOT NULL,
		status     TEXT NOT NULL DEFAULT 'pending',
		created_at INTEGER NOT NULL,
		decided_at INTEGER
	);
	CREATE INDEX IF NOT EXISTS idx_suggestions_status ON suggestions(status, created_at DESC);
	CREATE TABLE IF NOT EXISTS notifications (
		id         TEXT PRIMARY KEY,
		dedupe_key TEXT NOT NULL UNIQUE,
		kind       TEXT NOT NULL,
		ref_id     TEXT,
		title      TEXT NOT NULL,
		body       TEXT NOT NULL,
		created_at INTEGER NOT NULL,
		ack_at     INTEGER
	);
	CREATE INDEX IF NOT EXISTS idx_notifications_pending ON notifications(ack_at, created_at);
	CREATE TABLE IF NOT EXISTS agent_todos (
		id         TEXT PRIMARY KEY,
		task_id    TEXT NOT NULL,
		content    TEXT NOT NULL,
		status     TEXT NOT NULL DEFAULT 'pending',
		created_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_agent_todos_task ON agent_todos(task_id, status);
	CREATE TABLE IF NOT EXISTS agent_goals (
		id         TEXT PRIMARY KEY,
		task_id    TEXT NOT NULL,
		statement  TEXT NOT NULL,
		notes      TEXT NOT NULL DEFAULT '',
		status     TEXT NOT NULL DEFAULT 'active',
		created_at INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_agent_goals_task ON agent_goals(task_id, status);
	`,
	// v11: Rust task columns and DAG dependencies (ADR-0009). A task remembers
	// the assistant, workspace and model profile it was created with; a dep is
	// an edge parent → child with fanout/join semantics.
	`
	ALTER TABLE tasks ADD COLUMN bot_id TEXT;
	ALTER TABLE tasks ADD COLUMN work_dir TEXT;
	ALTER TABLE tasks ADD COLUMN model_profile TEXT;
	ALTER TABLE tasks ADD COLUMN project_id TEXT;
	CREATE TABLE IF NOT EXISTS task_deps (
		parent_id  TEXT NOT NULL,
		child_id   TEXT NOT NULL,
		kind       TEXT NOT NULL,
		created_at INTEGER NOT NULL,
		PRIMARY KEY (parent_id, child_id)
	);
	CREATE INDEX IF NOT EXISTS idx_task_deps_child ON task_deps(child_id);
	`,
	// v12: control-plane and sync tables ported from the Rust store.
	`
	CREATE TABLE IF NOT EXISTS devices (
		id           TEXT PRIMARY KEY,
		name         TEXT NOT NULL,
		secret_hash  TEXT NOT NULL,
		created_at   INTEGER NOT NULL,
		revoked_at   INTEGER,
		last_seen    INTEGER,
		device_pubkey TEXT
	);
	CREATE TABLE IF NOT EXISTS sync_cursors (
		client_id  TEXT PRIMARY KEY,
		position   INTEGER NOT NULL,
		updated_at INTEGER NOT NULL
	);
	CREATE TABLE IF NOT EXISTS seen_sources (
		key        TEXT PRIMARY KEY,
		seen_at    INTEGER NOT NULL
	);
	CREATE TABLE IF NOT EXISTS federation_outbox (
		message_id TEXT PRIMARY KEY,
		recipient  TEXT NOT NULL,
		envelope   TEXT NOT NULL,
		created_at INTEGER NOT NULL,
		sent_at    INTEGER
	);
	CREATE TABLE IF NOT EXISTS federation_receipts (
		message_id TEXT NOT NULL,
		recipient  TEXT NOT NULL,
		received_at INTEGER NOT NULL,
		PRIMARY KEY (message_id, recipient)
	);
	CREATE TABLE IF NOT EXISTS federation_permits (
		id         TEXT PRIMARY KEY,
		peer       TEXT NOT NULL,
		fields     TEXT NOT NULL,
		expires_at INTEGER NOT NULL,
		created_at INTEGER NOT NULL
	);
	`,
	// v13: on-demand health, location and spend data (Rust v18/v17 parity).
	`
	CREATE TABLE IF NOT EXISTS health_samples (
		metric      TEXT NOT NULL,
		recorded_at INTEGER NOT NULL,
		value       REAL NOT NULL,
		unit        TEXT NOT NULL DEFAULT '',
		source      TEXT NOT NULL DEFAULT 'apple_health',
		created_at  INTEGER NOT NULL,
		PRIMARY KEY (metric, recorded_at)
	);
	CREATE INDEX IF NOT EXISTS idx_health_metric_time ON health_samples(metric, recorded_at);
	CREATE TABLE IF NOT EXISTS spend_records (
		id         TEXT PRIMARY KEY,
		amount     REAL NOT NULL,
		currency   TEXT NOT NULL DEFAULT 'CNY',
		category   TEXT NOT NULL,
		note       TEXT NOT NULL DEFAULT '',
		spent_at   INTEGER NOT NULL,
		created_at INTEGER NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_spend_time ON spend_records(spent_at DESC);
	CREATE TABLE IF NOT EXISTS location_requests (
		id          TEXT PRIMARY KEY,
		status      TEXT NOT NULL,
		lat         REAL,
		lng         REAL,
		accuracy    REAL,
		created_at  INTEGER NOT NULL,
		resolved_at INTEGER
	);
	`,
	// v14: A2UI stream state (task-scoped sessions and ordered frames).
	`
	CREATE TABLE IF NOT EXISTS a2ui_sessions (
		session_id TEXT PRIMARY KEY,
		bot_id     TEXT NOT NULL,
		created_at INTEGER NOT NULL
	);
	CREATE TABLE IF NOT EXISTS a2ui_streams (
		stream_id         TEXT PRIMARY KEY,
		bot_id            TEXT NOT NULL,
		session_id        TEXT NOT NULL,
		source_message_id INTEGER NOT NULL,
		status            TEXT NOT NULL DEFAULT 'open',
		last_seq          INTEGER NOT NULL DEFAULT 0,
		error_code        TEXT,
		created_at        INTEGER NOT NULL,
		updated_at        INTEGER NOT NULL
	);
	CREATE INDEX IF NOT EXISTS idx_a2ui_streams_session ON a2ui_streams(session_id, created_at DESC);
	CREATE TABLE IF NOT EXISTS a2ui_stream_frames (
		stream_id  TEXT NOT NULL,
		seq        INTEGER NOT NULL,
		frame_json TEXT NOT NULL,
		created_at INTEGER NOT NULL,
		PRIMARY KEY (stream_id, seq)
	);
	CREATE TABLE IF NOT EXISTS a2ui_surfaces (
		session_id       TEXT NOT NULL,
		surface_id       TEXT NOT NULL,
		stream_id        TEXT NOT NULL,
		catalog_id       TEXT,
		components_json  TEXT NOT NULL,
		data_model_json  TEXT NOT NULL,
		updated_at       INTEGER NOT NULL,
		PRIMARY KEY (session_id, surface_id)
	);
	CREATE TABLE IF NOT EXISTS a2ui_pending_functions (
		session_id       TEXT NOT NULL,
		function_call_id TEXT NOT NULL,
		stream_id        TEXT NOT NULL,
		surface_id       TEXT,
		function_name    TEXT NOT NULL,
		call_json        TEXT NOT NULL,
		status           TEXT NOT NULL DEFAULT 'pending',
		response_json    TEXT,
		created_at       INTEGER NOT NULL,
		updated_at       INTEGER NOT NULL,
		PRIMARY KEY (session_id, function_call_id)
	);
	CREATE TABLE IF NOT EXISTS a2ui_start_requests (
		bot_id       TEXT NOT NULL,
		request_id   TEXT NOT NULL,
		request_hash TEXT NOT NULL,
		stream_id    TEXT,
		status       TEXT NOT NULL,
		receipt_json TEXT,
		error_code   TEXT,
		created_at   INTEGER NOT NULL,
		updated_at   INTEGER NOT NULL,
		PRIMARY KEY (bot_id, request_id)
	);
	`,
}

// Open opens (or creates) the database at path and applies the migrations.
func Open(path string) (*Store, error) {
	if dir := filepath.Dir(path); dir != "" {
		if err := os.MkdirAll(dir, 0o700); err != nil {
			return nil, fmt.Errorf("create data dir: %w", err)
		}
	}
	dsn := "file:" + path + "?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=foreign_keys(ON)&_pragma=synchronous(NORMAL)"
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open database: %w", err)
	}
	// A single connection keeps the write path serialized, the way the Rust
	// store's single Connection does.
	db.SetMaxOpenConns(1)
	if err := db.Ping(); err != nil {
		db.Close()
		return nil, fmt.Errorf("ping database: %w", err)
	}
	s := &Store{db: db, path: path}
	if err := s.migrate(); err != nil {
		db.Close()
		return nil, err
	}
	return s, nil
}

// Close releases the database.
func (s *Store) Close() error { return s.db.Close() }

// Path reports the database file.
func (s *Store) Path() string { return s.path }

// DB exposes the raw database for a companion table owner (approvals). The
// store keeps its write serialization through the same single connection.
func (s *Store) DB() *sql.DB { return s.db }

// migrate applies the unapplied migration scripts and records the version.
func (s *Store) migrate() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	var current int64
	if err := s.db.QueryRow("PRAGMA user_version").Scan(&current); err != nil {
		return fmt.Errorf("read user_version: %w", err)
	}
	for i, script := range migrations {
		version := int64(i) + 1
		if current >= version {
			continue
		}
		if _, err := s.db.Exec(script); err != nil {
			return fmt.Errorf("migration v%d: %w", version, err)
		}
		if _, err := s.db.Exec(fmt.Sprintf("PRAGMA user_version = %d", version)); err != nil {
			return fmt.Errorf("set user_version %d: %w", version, err)
		}
	}
	return nil
}

// SchemaVersion reports the database version.
func (s *Store) SchemaVersion() (int64, error) {
	var v int64
	err := s.db.QueryRow("PRAGMA user_version").Scan(&v)
	return v, err
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

// InsertTask stores a new task and its task_created event in one transaction.
func (s *Store) InsertTask(task Task) (Task, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	tx, err := s.db.Begin()
	if err != nil {
		return Task{}, fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback()

	now := nowMS()
	if task.CreatedAt == 0 {
		task.CreatedAt = now
	}
	task.UpdatedAt = now
	if task.State == "" {
		task.State = StateQueued
	}
	if _, err := tx.Exec(
		`INSERT INTO tasks (id,title,prompt,state,seq,step_seq,session_id,last_error,result,bot_id,work_dir,model_profile,project_id,created_at,updated_at)
		 VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
		task.ID, task.Title, task.Prompt, string(task.State), task.Seq, task.StepSeq,
		nullString(task.SessionID), nullString(task.LastError), nullString(task.Result),
		nullString(task.BotID), nullString(task.WorkDir), nullString(task.ModelProfile), nullString(task.ProjectID),
		task.CreatedAt, task.UpdatedAt,
	); err != nil {
		return Task{}, fmt.Errorf("insert task: %w", err)
	}
	if _, err := insertEvent(tx, task.ID, KindTaskCreated, map[string]any{"type": KindTaskCreated}); err != nil {
		return Task{}, err
	}
	if err := tx.Commit(); err != nil {
		return Task{}, fmt.Errorf("commit: %w", err)
	}
	stored, err := s.getTask(task.ID)
	if err != nil {
		return Task{}, err
	}
	return stored, nil
}

// Transition moves a task to the next state and records the change in the
// same transaction. An illegal move is an error and changes nothing.
func (s *Store) Transition(taskID string, next State) (Task, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	task, err := s.getTask(taskID)
	if err != nil {
		return Task{}, err
	}
	if task.ID == "" {
		return Task{}, fmt.Errorf("任务不存在：%s", taskID)
	}
	from := task.State
	state, err := from.Transition(next, taskID)
	if err != nil {
		return Task{}, err
	}
	tx, err := s.db.Begin()
	if err != nil {
		return Task{}, fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback()
	now := nowMS()
	if _, err := tx.Exec("UPDATE tasks SET state = ?, updated_at = ? WHERE id = ?",
		string(state), now, taskID); err != nil {
		return Task{}, fmt.Errorf("update task state: %w", err)
	}
	if _, err := insertEvent(tx, taskID, KindStateChanged, stateChangedPayload{
		Type: KindStateChanged, From: from, To: state,
	}); err != nil {
		return Task{}, err
	}
	if err := tx.Commit(); err != nil {
		return Task{}, fmt.Errorf("commit: %w", err)
	}
	task.State = state
	task.UpdatedAt = now
	return task, nil
}

// SetError writes the task's last error summary (no body text).
func (s *Store) SetError(taskID string, errMsg string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec("UPDATE tasks SET last_error = ?, updated_at = ? WHERE id = ?",
		nullString(errMsg), nowMS(), taskID)
	return err
}

// SetResult writes the task's produced output.
func (s *Store) SetResult(taskID, result string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec("UPDATE tasks SET result = ?, updated_at = ? WHERE id = ?",
		nullString(result), nowMS(), taskID)
	return err
}

// SetSessionID pins the session that carries the task's conversation.
func (s *Store) SetSessionID(taskID, sessionID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec("UPDATE tasks SET session_id = ?, updated_at = ? WHERE id = ?",
		nullString(sessionID), nowMS(), taskID)
	return err
}

// AppendEvent adds one event to the log.
func (s *Store) AppendEvent(taskID, kind string, payload any) (Event, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	tx, err := s.db.Begin()
	if err != nil {
		return Event{}, fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback()
	ev, err := insertEvent(tx, taskID, kind, payload)
	if err != nil {
		return Event{}, err
	}
	if err := tx.Commit(); err != nil {
		return Event{}, fmt.Errorf("commit: %w", err)
	}
	return ev, nil
}

// AppendAgentMessage records a message preview (never the full body).
func (s *Store) AppendAgentMessage(taskID, role, preview string) error {
	_, err := s.AppendEvent(taskID, KindAgentMessage, agentMessagePayload{
		Type: KindAgentMessage, Role: role, Preview: preview,
	})
	return err
}

// AppendNote records a free-text note.
func (s *Store) AppendNote(taskID, text string) error {
	_, err := s.AppendEvent(taskID, KindNote, notePayload{Type: KindNote, Text: text})
	return err
}

// insertEvent writes one event row and mirrors its seq onto the task, inside
// the caller's transaction.
func insertEvent(tx *sql.Tx, taskID, kind string, payload any) (Event, error) {
	encoded, err := json.Marshal(payload)
	if err != nil {
		return Event{}, fmt.Errorf("encode event payload: %w", err)
	}
	var seq int64
	if err := tx.QueryRow("SELECT COALESCE(MAX(seq), 0) + 1 FROM task_events WHERE task_id = ?", taskID).Scan(&seq); err != nil {
		return Event{}, fmt.Errorf("allocate event seq: %w", err)
	}
	if seq == 0 {
		seq = 1
	}
	ev := Event{
		EventID:       newID(),
		TaskID:        taskID,
		Seq:           seq,
		Kind:          kind,
		Payload:       encoded,
		SchemaVersion: EventSchemaVersion,
		CreatedAt:     nowMS(),
	}
	if _, err := tx.Exec(
		`INSERT INTO task_events (event_id,task_id,seq,kind,payload,schema_version,created_at)
		 VALUES (?,?,?,?,?,?,?)`,
		ev.EventID, ev.TaskID, ev.Seq, ev.Kind, string(ev.Payload), ev.SchemaVersion, ev.CreatedAt,
	); err != nil {
		return Event{}, fmt.Errorf("insert event: %w", err)
	}
	if _, err := tx.Exec("UPDATE tasks SET seq = ? WHERE id = ?", seq, taskID); err != nil {
		return Event{}, fmt.Errorf("mirror seq onto task: %w", err)
	}
	return ev, nil
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

const taskColumns = "id,title,prompt,state,seq,step_seq,session_id,last_error,result,bot_id,work_dir,model_profile,project_id,created_at,updated_at"

// GetTask reads one task. A missing task returns a zero Task and no error.
func (s *Store) GetTask(id string) (Task, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.getTask(id)
}

func (s *Store) getTask(id string) (Task, error) {
	row := s.db.QueryRow("SELECT "+taskColumns+" FROM tasks WHERE id = ?", id)
	task, err := scanTask(row)
	if errors.Is(err, sql.ErrNoRows) {
		return Task{}, nil
	}
	if err != nil {
		return Task{}, fmt.Errorf("get task: %w", err)
	}
	return task, nil
}

// ListTasks returns the tasks newest first.
func (s *Store) ListTasks(limit int) ([]Task, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	query := "SELECT " + taskColumns + " FROM tasks ORDER BY created_at DESC"
	var rows *sql.Rows
	var err error
	if limit > 0 {
		rows, err = s.db.Query(query+" LIMIT ?", limit)
	} else {
		rows, err = s.db.Query(query)
	}
	if err != nil {
		return nil, fmt.Errorf("list tasks: %w", err)
	}
	defer rows.Close()
	var out []Task
	for rows.Next() {
		task, err := scanTask(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, task)
	}
	return out, rows.Err()
}

// Events reads the task's events by ascending seq, optionally after a seq.
func (s *Store) Events(taskID string, after int64, limit int) ([]Event, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	query := `SELECT event_id,task_id,seq,kind,payload,schema_version,created_at
	          FROM task_events WHERE task_id = ? AND seq > ? ORDER BY seq ASC`
	var rows *sql.Rows
	var err error
	if limit > 0 {
		rows, err = s.db.Query(query+" LIMIT ?", taskID, after, limit)
	} else {
		rows, err = s.db.Query(query, taskID, after)
	}
	if err != nil {
		return nil, fmt.Errorf("read events: %w", err)
	}
	defer rows.Close()
	var out []Event
	for rows.Next() {
		var (
			ev      Event
			payload string
		)
		if err := rows.Scan(&ev.EventID, &ev.TaskID, &ev.Seq, &ev.Kind, &payload, &ev.SchemaVersion, &ev.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan event: %w", err)
		}
		ev.Payload = json.RawMessage(payload)
		out = append(out, ev)
	}
	return out, rows.Err()
}

// AllEvents returns the newest global audit events, oldest first within the
// selected window (the same order the CLI prints).
func (s *Store) AllEvents(limit int) ([]Event, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if limit <= 0 || limit > 1000 {
		limit = 200
	}
	rows, err := s.db.Query(`SELECT event_id,task_id,seq,kind,payload,schema_version,created_at
		FROM (SELECT * FROM task_events ORDER BY created_at DESC, seq DESC LIMIT ?)
		ORDER BY created_at ASC, seq ASC`, limit)
	if err != nil {
		return nil, fmt.Errorf("list audit events: %w", err)
	}
	defer rows.Close()
	var out []Event
	for rows.Next() {
		var ev Event
		var payload string
		if err := rows.Scan(&ev.EventID, &ev.TaskID, &ev.Seq, &ev.Kind, &payload, &ev.SchemaVersion, &ev.CreatedAt); err != nil {
			return nil, err
		}
		ev.Payload = json.RawMessage(payload)
		out = append(out, ev)
	}
	if out == nil {
		out = []Event{}
	}
	return out, rows.Err()
}

// CountEvents reports how many events a task has.
func (s *Store) CountEvents(taskID string) (int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var n int64
	err := s.db.QueryRow("SELECT COUNT(*) FROM task_events WHERE task_id = ?", taskID).Scan(&n)
	return n, err
}

// ---------------------------------------------------------------------------
// Runs and steps (durable bookkeeping; the semantics are the Rust backend's
// run.rs: prepared → dispatched → completed/failed/uncertain)
// ---------------------------------------------------------------------------

// RunState is the state of one durable run.
type RunState string

const (
	RunQueued      RunState = "queued"
	RunRunning     RunState = "running"
	RunWaitingUser RunState = "waiting_user"
	RunFailed      RunState = "failed"
	RunCompleted   RunState = "completed"
	RunCancelled   RunState = "cancelled"
)

// ActionType classifies a step's side effect; only reads and explicitly
// idempotent writes may auto-retry (the Rust backend's conservative rule).
type ActionType string

const (
	ActionTypeReadOnly        ActionType = "read_only"
	ActionTypeIdempotentWrite ActionType = "idempotent_write"
	ActionTypeReversibleWrite ActionType = "reversible_write"
	ActionTypeExternalWrite   ActionType = "external_write"
	ActionTypeIrreversible    ActionType = "irreversible"
)

// Run is one row of the runs table: the durable record of a task's
// side-effectful execution span.
type Run struct {
	ID        string `json:"id"`
	TaskID    string `json:"task_id"`
	Status    string `json:"status"`
	CreatedAt int64  `json:"created_at"`
	UpdatedAt int64  `json:"updated_at"`
}

// StepState is the state of one step of a run.
type StepState string

const (
	StepPrepared   StepState = "prepared"
	StepDispatched StepState = "dispatched"
	StepUncertain  StepState = "uncertain"
	StepFailed     StepState = "failed"
	StepCompleted  StepState = "completed"
)

// RunStep is one row of the run_steps table.
type RunStep struct {
	ID             string `json:"id"`
	RunID          string `json:"run_id"`
	Action         string `json:"action"`
	ActionType     string `json:"action_type"`
	Status         string `json:"status"`
	Attempts       int64  `json:"attempts"`
	IdempotencyKey string `json:"idempotency_key"`
	ParamsHash     string `json:"params_hash"`
	CreatedAt      int64  `json:"created_at"`
	UpdatedAt      int64  `json:"updated_at"`
}

// BeginRun returns the task's active run (queued/running/waiting_user,
// newest first) or starts a new one now in running. The same semantics as
// the Rust backend's begin_run: one active run per task.
func (s *Store) BeginRun(taskID string) (Run, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	tx, err := s.db.Begin()
	if err != nil {
		return Run{}, fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback()
	var run Run
	var status string
	err = tx.QueryRow(
		`SELECT id,task_id,status,created_at,updated_at FROM runs
		  WHERE task_id = ? AND status IN ('queued','running','waiting_user')
		  ORDER BY created_at DESC LIMIT 1`, taskID,
	).Scan(&run.ID, &run.TaskID, &status, &run.CreatedAt, &run.UpdatedAt)
	if err == nil {
		if err := tx.Commit(); err != nil {
			return Run{}, fmt.Errorf("commit: %w", err)
		}
		run.Status = status
		return run, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return Run{}, fmt.Errorf("find active run: %w", err)
	}
	now := nowMS()
	run = Run{ID: newID(), TaskID: taskID, Status: string(RunRunning), CreatedAt: now, UpdatedAt: now}
	if _, err := tx.Exec(
		"INSERT INTO runs (id,task_id,status,created_at,updated_at) VALUES (?,?,?,?,?)",
		run.ID, run.TaskID, run.Status, run.CreatedAt, run.UpdatedAt,
	); err != nil {
		return Run{}, fmt.Errorf("insert run: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return Run{}, fmt.Errorf("commit: %w", err)
	}
	return run, nil
}

// RunStatus reads the run's current status.
func (s *Store) RunStatus(runID string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var status string
	if err := s.db.QueryRow("SELECT status FROM runs WHERE id = ?", runID).Scan(&status); err != nil {
		return "", fmt.Errorf("read run status: %w", err)
	}
	return status, nil
}

// SetRunStatus moves the run to another status; the caller owns the legal
// transitions, as in the Rust backend.
func (s *Store) SetRunStatus(runID string, status RunState) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec("UPDATE runs SET status = ?, updated_at = ? WHERE id = ?",
		string(status), nowMS(), runID)
	if err != nil {
		return fmt.Errorf("update run status: %w", err)
	}
	return nil
}

// PrepareRunStep creates (or resumes) the step a logical operation runs as.
// The step id is the idempotency key itself, so a replayed logical step binds
// to the same row. The guards are the Rust backend's:
//
//   - the run must be running;
//   - a step bound to another action/type/hash refuses the key;
//   - completed never re-dispatches (the idempotency record replays instead);
//   - dispatched or uncertain refuses a re-send;
//   - a failed non-retryable write needs a person, a failed read-only step
//     (or a fresh one) is prepared again with attempts bumped.
func (s *Store) PrepareRunStep(runID, logicalStepID, action, actionType, paramsHash string) (RunStep, error) {
	key := IdempotencyKey(runID, logicalStepID)
	s.mu.Lock()
	defer s.mu.Unlock()
	tx, err := s.db.Begin()
	if err != nil {
		return RunStep{}, fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback()
	var status string
	if err := tx.QueryRow("SELECT status FROM runs WHERE id = ?", runID).Scan(&status); err != nil {
		return RunStep{}, fmt.Errorf("read run: %w", err)
	}
	if status != string(RunRunning) {
		return RunStep{}, fmt.Errorf("run 未处于 running，不能派发工具步骤（%s）", status)
	}
	now := nowMS()
	var step RunStep
	err = tx.QueryRow(
		`SELECT id,run_id,action,action_type,status,attempts,idempotency_key,params_hash,created_at,updated_at
		   FROM run_steps WHERE id = ?`, key,
	).Scan(&step.ID, &step.RunID, &step.Action, &step.ActionType, &step.Status, &step.Attempts,
		&step.IdempotencyKey, &step.ParamsHash, &step.CreatedAt, &step.UpdatedAt)
	switch {
	case err == nil:
		if step.RunID != runID || step.Action != action || step.ActionType != actionType || step.ParamsHash != paramsHash {
			return RunStep{}, fmt.Errorf("逻辑步骤 ID 已绑定到不同动作或参数，拒绝复用幂等键")
		}
		switch StepState(step.Status) {
		case StepCompleted:
			if err := tx.Commit(); err != nil {
				return RunStep{}, fmt.Errorf("commit: %w", err)
			}
			return step, nil
		case StepDispatched, StepUncertain:
			return RunStep{}, fmt.Errorf("该步骤结果不明或仍在派发中；先对账/等待用户处理，不能重发")
		case StepFailed:
			if ActionType(actionType) != ActionTypeReadOnly && ActionType(actionType) != ActionTypeIdempotentWrite {
				return RunStep{}, fmt.Errorf("该写操作已失败；需用户明确处理后才能重试")
			}
			fallthrough
		case StepPrepared:
			if _, err := tx.Exec(
				"UPDATE run_steps SET status = ?, attempts = attempts + 1, updated_at = ? WHERE id = ?",
				string(StepPrepared), now, key,
			); err != nil {
				return RunStep{}, fmt.Errorf("re-prepare step: %w", err)
			}
			step.Status = string(StepPrepared)
			step.Attempts++
			step.UpdatedAt = now
		}
	case errors.Is(err, sql.ErrNoRows):
		step = RunStep{
			ID: key, RunID: runID, Action: action, ActionType: actionType,
			Status: string(StepPrepared), Attempts: 1,
			IdempotencyKey: key, ParamsHash: paramsHash,
			CreatedAt: now, UpdatedAt: now,
		}
		if _, err := tx.Exec(
			`INSERT INTO run_steps (id,run_id,action,action_type,status,attempts,idempotency_key,params_hash,created_at,updated_at)
			 VALUES (?,?,?,?,?,?,?,?,?,?)`,
			step.ID, step.RunID, step.Action, step.ActionType, step.Status, step.Attempts,
			step.IdempotencyKey, step.ParamsHash, step.CreatedAt, step.UpdatedAt,
		); err != nil {
			return RunStep{}, fmt.Errorf("insert step: %w", err)
		}
	default:
		return RunStep{}, fmt.Errorf("read step: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return RunStep{}, fmt.Errorf("commit: %w", err)
	}
	return step, nil
}

// MarkStepDispatched moves a prepared step to dispatched.
func (s *Store) MarkStepDispatched(stepID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	n, err := s.db.Exec(
		"UPDATE run_steps SET status = ?, updated_at = ? WHERE id = ? AND status = ?",
		string(StepDispatched), nowMS(), stepID, string(StepPrepared))
	if err != nil {
		return fmt.Errorf("mark step dispatched: %w", err)
	}
	if n, _ := n.RowsAffected(); n != 1 {
		return fmt.Errorf("步骤不是 prepared 状态，不能派发")
	}
	return nil
}

// CompleteRunStep closes a step as completed. A dispatched or uncertain step
// completes only with a confirmed idempotency record — the crash-safe rule:
// a result recorded before the crash is proof of completion.
func (s *Store) CompleteRunStep(stepID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback()
	var status, key string
	if err := tx.QueryRow("SELECT status,idempotency_key FROM run_steps WHERE id = ?", stepID).Scan(&status, &key); err != nil {
		return fmt.Errorf("read step: %w", err)
	}
	if StepState(status) == StepCompleted {
		if err := tx.Commit(); err != nil {
			return fmt.Errorf("commit: %w", err)
		}
		return nil
	}
	switch StepState(status) {
	case StepDispatched, StepUncertain:
		// fine: the caller confirmed the result.
	case StepPrepared:
		var cached bool
		if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM idempotency WHERE key = ?)", key).Scan(&cached); err != nil {
			return fmt.Errorf("read idempotency: %w", err)
		}
		if !cached {
			return fmt.Errorf("prepared 步骤没有已确认幂等结果，不能提交 checkpoint")
		}
	default:
		return fmt.Errorf("只有已派发或已对账成功的步骤才能提交 checkpoint")
	}
	if _, err := tx.Exec(
		"UPDATE run_steps SET status = ?, updated_at = ? WHERE id = ?",
		string(StepCompleted), nowMS(), stepID,
	); err != nil {
		return fmt.Errorf("complete step: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	return nil
}

// FailRunStep marks a dispatched step failed and clears the run's pointer.
func (s *Store) FailRunStep(stepID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	var runID string
	if err := s.db.QueryRow("SELECT run_id FROM run_steps WHERE id = ?", stepID).Scan(&runID); err != nil {
		return fmt.Errorf("read step: %w", err)
	}
	now := nowMS()
	if _, err := s.db.Exec(
		"UPDATE run_steps SET status = ?, updated_at = ? WHERE id = ? AND status = ?",
		string(StepFailed), now, stepID, string(StepDispatched)); err != nil {
		return fmt.Errorf("fail step: %w", err)
	}
	return nil
}

// MarkStepUncertain records an unknown result: the step goes uncertain and
// the run stops in waiting_user until a person reconciles it.
func (s *Store) MarkStepUncertain(taskID, stepID string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	var runID string
	if err := s.db.QueryRow("SELECT run_id FROM run_steps WHERE id = ?", stepID).Scan(&runID); err != nil {
		return fmt.Errorf("read step: %w", err)
	}
	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback()
	now := nowMS()
	if _, err := tx.Exec(
		"UPDATE run_steps SET status = ?, updated_at = ? WHERE id = ? AND status = ?",
		string(StepUncertain), now, stepID, string(StepDispatched)); err != nil {
		return fmt.Errorf("mark step uncertain: %w", err)
	}
	if _, err := tx.Exec(
		"UPDATE runs SET status = ?, updated_at = ? WHERE id = ?",
		string(RunWaitingUser), now, runID); err != nil {
		return fmt.Errorf("park run: %w", err)
	}
	// The audit row names the reconcile decision a person must make.
	if _, err := insertEvent(tx, taskID, KindNote, map[string]any{
		"type": KindNote,
		"text": "步骤结果未知（run " + runID + "，step " + stepID + "）：需要人工对账（confirmed_applied / confirmed_not_applied）",
	}); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	return nil
}

// HasUncertainSteps reports whether the run has steps whose result is unknown.
func (s *Store) HasUncertainSteps(runID string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var n int64
	if err := s.db.QueryRow(
		"SELECT COUNT(*) FROM run_steps WHERE run_id = ? AND status = ?",
		runID, string(StepUncertain)).Scan(&n); err != nil {
		return false, fmt.Errorf("count uncertain steps: %w", err)
	}
	return n > 0, nil
}

// IdempotencyKey is the stable key of one logical step inside a run:
// run:{run_id}:step:{sha256(logical_step_id)}. The hash keeps unrelated
// callers from guessing another step's key.
func IdempotencyKey(runID, logicalStepID string) string {
	digest := sha256.Sum256([]byte(logicalStepID))
	return fmt.Sprintf("run:%s:step:%s", runID, hex.EncodeToString(digest[:]))
}

// IdempotentLookup returns the recorded result of a key, if any.
func (s *Store) IdempotentLookup(key string) (string, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var result string
	err := s.db.QueryRow("SELECT result FROM idempotency WHERE key = ?", key).Scan(&result)
	if errors.Is(err, sql.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, fmt.Errorf("lookup idempotency: %w", err)
	}
	return result, true, nil
}

// IdempotentRecord stores a confirmed result under its key.
func (s *Store) IdempotentRecord(key, tool, result string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.db.Exec(
		"INSERT OR REPLACE INTO idempotency (key,tool,result,created_at) VALUES (?,?,?,?)",
		key, tool, result, nowMS()); err != nil {
		return fmt.Errorf("record idempotency: %w", err)
	}
	return nil
}

// ---------------------------------------------------------------------------
// Souls (one bot's persona draft)
// ---------------------------------------------------------------------------

// SoulGet returns a bot's soul text; an absent row is ("", false, nil).
func (s *Store) SoulGet(botID string) (string, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var content string
	err := s.db.QueryRow("SELECT content FROM souls WHERE bot_id = ?", botID).Scan(&content)
	if errors.Is(err, sql.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, fmt.Errorf("get soul: %w", err)
	}
	return content, true, nil
}

// SoulSet stores a bot's soul text; an empty string deletes the row (the
// Rust backend's rule: no draft = the same as the global agent rules).
func (s *Store) SoulSet(botID, content string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if strings.TrimSpace(content) == "" {
		_, err := s.db.Exec("DELETE FROM souls WHERE bot_id = ?", botID)
		if err != nil {
			return fmt.Errorf("delete soul: %w", err)
		}
		return nil
	}
	_, err := s.db.Exec(
		"INSERT OR REPLACE INTO souls (bot_id, content, updated_at) VALUES (?,?,?)",
		botID, content, nowMS())
	if err != nil {
		return fmt.Errorf("set soul: %w", err)
	}
	return nil
}

// ---------------------------------------------------------------------------
// Usage (numbers only; never prompt or reply text)
// ---------------------------------------------------------------------------

// UsageRecord is one model call's token accounting.
type UsageRecord struct {
	ID           string  `json:"id"`
	TaskID       string  `json:"task_id"`
	CreatedAt    int64   `json:"created_at"`
	Provider     string  `json:"provider"`
	Model        string  `json:"model"`
	InputTokens  int64   `json:"input_tokens"`
	OutputTokens int64   `json:"output_tokens"`
	CacheRead    int64   `json:"cache_read"`
	CacheWrite   int64   `json:"cache_write"`
	TotalTokens  int64   `json:"total_tokens"`
	CostUSD      float64 `json:"cost_usd"`
}

// InsertUsage appends one usage row.
func (s *Store) InsertUsage(r UsageRecord) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if r.ID == "" {
		r.ID = newID()
	}
	if r.CreatedAt == 0 {
		r.CreatedAt = nowMS()
	}
	_, err := s.db.Exec(
		`INSERT INTO usage_records (id,task_id,created_at,provider,model,input_tokens,output_tokens,cache_read,cache_write,total_tokens,cost_usd)
		 VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
		r.ID, r.TaskID, r.CreatedAt, r.Provider, r.Model,
		r.InputTokens, r.OutputTokens, r.CacheRead, r.CacheWrite, r.TotalTokens, r.CostUSD)
	if err != nil {
		return fmt.Errorf("insert usage: %w", err)
	}
	return nil
}

// UsageDailyRow is one local day's aggregate.
type UsageDailyRow struct {
	Date    string  `json:"date"`
	Calls   int64   `json:"calls"`
	Tokens  int64   `json:"tokens"`
	CostUSD float64 `json:"cost_usd"`
}

// UsageDaily aggregates usage per local day since a timestamp, oldest first.
// taskPrefix filters by task title prefix (the bot's tasks are titled
// "bot:<id>: …"), matching the Rust backend's rule.
func (s *Store) UsageDaily(sinceMS int64, taskPrefix string) ([]UsageDailyRow, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	query := `SELECT date(u.created_at / 1000, 'unixepoch', 'localtime') AS day,
	                 COUNT(*), SUM(u.total_tokens), SUM(u.cost_usd)
	          FROM usage_records u
	          LEFT JOIN tasks t ON t.id = u.task_id
	          WHERE u.created_at >= ?`
	args := []any{sinceMS}
	if taskPrefix != "" {
		query += " AND substr(t.title, 1, length(?)) = ?"
		args = append(args, taskPrefix, taskPrefix)
	}
	query += " GROUP BY day ORDER BY day ASC"
	rows, err := s.db.Query(query, args...)
	if err != nil {
		return nil, fmt.Errorf("usage daily: %w", err)
	}
	defer rows.Close()
	var out []UsageDailyRow
	for rows.Next() {
		var row UsageDailyRow
		if err := rows.Scan(&row.Date, &row.Calls, &row.Tokens, &row.CostUSD); err != nil {
			return nil, fmt.Errorf("scan usage daily: %w", err)
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// ---------------------------------------------------------------------------
// Memories (long-term facts; per-agent plus the legacy shared pool)
// ---------------------------------------------------------------------------

// Memory is one long-term fact row.
type Memory struct {
	ID              string `json:"id"`
	Content         string `json:"content"`
	AgentID         string `json:"agent_id"`
	Source          string `json:"source"`
	SourceTaskID    string `json:"source_task_id,omitempty"`
	SourceTaskTitle string `json:"source_task_title,omitempty"`
	CreatedAt       int64  `json:"created_at"`
	UpdatedAt       int64  `json:"updated_at"`
	LastAccessed    int64  `json:"last_accessed,omitempty"`
	ExpiresAt       int64  `json:"expires_at,omitempty"`
}

// LegacySharedAgentID is the pool old rows belong to.
const LegacySharedAgentID = "legacy_shared"

// RegisterAgent records an assistant's id and name; a repeat is a no-op.
func (s *Store) RegisterAgent(agentID, name string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := nowMS()
	_, err := s.db.Exec(
		"INSERT OR IGNORE INTO agents (agent_id, name, created_at, updated_at) VALUES (?,?,?,?)",
		agentID, name, now, now)
	if err != nil {
		return fmt.Errorf("register agent: %w", err)
	}
	return nil
}

// AgentRegistered reports whether an agent id was registered.
func (s *Store) AgentRegistered(agentID string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var n int64
	if err := s.db.QueryRow("SELECT COUNT(*) FROM agents WHERE agent_id = ?", agentID).Scan(&n); err != nil {
		return false, fmt.Errorf("check agent: %w", err)
	}
	return n > 0, nil
}

// MemoryList returns the agent's memories plus the legacy shared pool,
// newest first. Expired rows are excluded from listing (they stay in the
// table for audit), matching the Rust backend's manager view.
func (s *Store) MemoryList(agentID string, limit int) ([]Memory, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	now := nowMS()
	rows, err := s.db.Query(
		`SELECT m.id, m.content, m.agent_id, m.source, COALESCE(m.source_task_id,''),
		        COALESCE(t.title,''), m.created_at, m.updated_at,
		        COALESCE(m.last_accessed,0), COALESCE(m.expires_at,0)
		   FROM memories m LEFT JOIN tasks t ON t.id = m.source_task_id
		  WHERE m.invalid_at IS NULL
		    AND (m.agent_id = ? OR m.agent_id = ?)
		    AND (m.expires_at IS NULL OR m.expires_at = 0 OR m.expires_at > ?)
		  ORDER BY m.updated_at DESC LIMIT ?`,
		agentID, LegacySharedAgentID, now, limit)
	if err != nil {
		return nil, fmt.Errorf("list memories: %w", err)
	}
	defer rows.Close()
	var out []Memory
	for rows.Next() {
		var m Memory
		if err := rows.Scan(&m.ID, &m.Content, &m.AgentID, &m.Source, &m.SourceTaskID,
			&m.SourceTaskTitle, &m.CreatedAt, &m.UpdatedAt, &m.LastAccessed, &m.ExpiresAt); err != nil {
			return nil, fmt.Errorf("scan memory: %w", err)
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

// MemoryCreate writes a user-authored fact for an agent.
func (s *Store) MemoryCreate(agentID, content string, expiresAt int64) (Memory, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := nowMS()
	m := Memory{
		ID: newID(), Content: content, AgentID: agentID, Source: "user",
		CreatedAt: now, UpdatedAt: now, ExpiresAt: expiresAt,
	}
	if _, err := s.db.Exec(
		`INSERT INTO memories (id,content,agent_id,source,created_at,updated_at,expires_at)
		 VALUES (?,?,?,?,?,?,?)`,
		m.ID, m.Content, m.AgentID, m.Source, m.CreatedAt, m.UpdatedAt, nullInt64(m.ExpiresAt)); err != nil {
		return Memory{}, fmt.Errorf("create memory: %w", err)
	}
	return m, nil
}

// MemoryUpdate rewrites a fact owned by the agent.
func (s *Store) MemoryUpdate(agentID, id, content string, expiresAt int64) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec(
		"UPDATE memories SET content = ?, expires_at = ?, updated_at = ? WHERE id = ? AND agent_id = ?",
		content, nullInt64(expiresAt), nowMS(), id, agentID)
	if err != nil {
		return false, fmt.Errorf("update memory: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// MemoryDelete removes a fact owned by the agent.
func (s *Store) MemoryDelete(agentID, id string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec("DELETE FROM memories WHERE id = ? AND agent_id = ?", id, agentID)
	if err != nil {
		return false, fmt.Errorf("delete memory: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// ---------------------------------------------------------------------------
// Scheduled tasks
// ---------------------------------------------------------------------------

// Schedule is one cron-scheduled task definition.
type Schedule struct {
	ID         string `json:"id"`
	Title      string `json:"title"`
	Prompt     string `json:"prompt"`
	BotID      string `json:"bot_id"`
	CronExpr   string `json:"cron_expr"`
	Enabled    bool   `json:"enabled"`
	NextRunAt  int64  `json:"next_run_at,omitempty"`
	LastRunAt  int64  `json:"last_run_at,omitempty"`
	LastTaskID string `json:"last_task_id,omitempty"`
	CreatedAt  int64  `json:"created_at"`
	UpdatedAt  int64  `json:"updated_at"`
}

// ScheduleList returns every schedule, oldest first.
func (s *Store) ScheduleList() ([]Schedule, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	rows, err := s.db.Query(
		`SELECT id,title,prompt,COALESCE(bot_id,''),cron_expr,enabled,
		        COALESCE(next_run_at,0),COALESCE(last_run_at,0),COALESCE(last_task_id,''),
		        created_at,updated_at
		   FROM scheduled_tasks ORDER BY created_at ASC`)
	if err != nil {
		return nil, fmt.Errorf("list schedules: %w", err)
	}
	defer rows.Close()
	var out []Schedule
	for rows.Next() {
		var sc Schedule
		var enabled int64
		if err := rows.Scan(&sc.ID, &sc.Title, &sc.Prompt, &sc.BotID, &sc.CronExpr, &enabled,
			&sc.NextRunAt, &sc.LastRunAt, &sc.LastTaskID, &sc.CreatedAt, &sc.UpdatedAt); err != nil {
			return nil, fmt.Errorf("scan schedule: %w", err)
		}
		sc.Enabled = enabled != 0
		out = append(out, sc)
	}
	return out, rows.Err()
}

// ScheduleSave upserts a schedule by id.
func (s *Store) ScheduleSave(sc Schedule) (Schedule, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := nowMS()
	if sc.ID == "" {
		sc.ID = newID()
		sc.CreatedAt = now
	}
	sc.UpdatedAt = now
	if _, err := s.db.Exec(
		`INSERT OR REPLACE INTO scheduled_tasks
		   (id,title,prompt,bot_id,cron_expr,enabled,next_run_at,last_run_at,last_task_id,created_at,updated_at)
		 VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
		sc.ID, sc.Title, sc.Prompt, nullString(sc.BotID), sc.CronExpr, boolInt(sc.Enabled),
		nullInt64(sc.NextRunAt), nullInt64(sc.LastRunAt), nullString(sc.LastTaskID),
		sc.CreatedAt, sc.UpdatedAt); err != nil {
		return Schedule{}, fmt.Errorf("save schedule: %w", err)
	}
	return sc, nil
}

// ScheduleDelete removes a schedule.
func (s *Store) ScheduleDelete(id string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec("DELETE FROM scheduled_tasks WHERE id = ?", id)
	if err != nil {
		return false, fmt.Errorf("delete schedule: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// ScheduleToggle flips a schedule's enabled flag.
func (s *Store) ScheduleToggle(id string, enabled bool) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec("UPDATE scheduled_tasks SET enabled = ?, updated_at = ? WHERE id = ?",
		boolInt(enabled), nowMS(), id)
	if err != nil {
		return false, fmt.Errorf("toggle schedule: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// ScheduleSetNext updates only the next fire time (used when enabling a
// schedule after it was paused).
func (s *Store) ScheduleSetNext(id string, nextRunAt int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(`UPDATE scheduled_tasks SET next_run_at = ?, updated_at = ? WHERE id = ?`,
		nullInt64(nextRunAt), nowMS(), id)
	if err != nil {
		return fmt.Errorf("set schedule next: %w", err)
	}
	return nil
}

// ScheduleMarkRun records a fired schedule and advances its next fire time.
// It is called before the task starts, so a crash cannot fire the same minute
// twice after a restart.
func (s *Store) ScheduleMarkRun(id, taskID string, nextRunAt, now int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(`UPDATE scheduled_tasks
		SET last_run_at = ?, last_task_id = ?, next_run_at = ?, updated_at = ?
		WHERE id = ?`, now, nullString(taskID), nullInt64(nextRunAt), now, id)
	if err != nil {
		return fmt.Errorf("mark schedule run: %w", err)
	}
	return nil
}

// ---------------------------------------------------------------------------
// Prefs (small key/value store for notification settings)
// ---------------------------------------------------------------------------

// PrefGet reads one preference value.
func (s *Store) PrefGet(key string) (string, bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var v string
	err := s.db.QueryRow("SELECT value FROM prefs WHERE key = ?", key).Scan(&v)
	if errors.Is(err, sql.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, fmt.Errorf("get pref: %w", err)
	}
	return v, true, nil
}

// PrefSet writes one preference value.
func (s *Store) PrefSet(key, value string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.db.Exec("INSERT OR REPLACE INTO prefs (key, value) VALUES (?,?)", key, value); err != nil {
		return fmt.Errorf("set pref: %w", err)
	}
	return nil
}

func nullInt64(v int64) any {
	if v == 0 {
		return nil
	}
	return v
}

func boolInt(b bool) int64 {
	if b {
		return 1
	}
	return 0
}

// ---------------------------------------------------------------------------
// Chat feed (the front agent's conversation rows)
// ---------------------------------------------------------------------------

// ChatMessage is one row of the chat feed.
type ChatMessage struct {
	Seq       int64  `json:"seq"`
	BotID     string `json:"bot_id"`
	Role      string `json:"role"`
	Text      string `json:"text"`
	TaskID    string `json:"task_id,omitempty"`
	CreatedAt int64  `json:"created_at"`
}

// ChatAppend writes one feed row and returns it with its allocated seq.
func (s *Store) ChatAppend(botID, role, text, taskID string) (ChatMessage, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := nowMS()
	res, err := s.db.Exec(
		`INSERT INTO chat_messages (bot_id, role, text, task_id, created_at) VALUES (?,?,?,?,?)`,
		botID, role, text, nullString(taskID), now)
	if err != nil {
		return ChatMessage{}, fmt.Errorf("append chat: %w", err)
	}
	seq, _ := res.LastInsertId()
	return ChatMessage{Seq: seq, BotID: botID, Role: role, Text: text, TaskID: taskID, CreatedAt: now}, nil
}

// ChatMessages returns a bot's feed rows after a seq (0 = from the start),
// oldest first. limit <= 0 means no limit.
func (s *Store) ChatMessages(botID string, after int64, limit int) ([]ChatMessage, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	query := `SELECT seq, bot_id, role, text, COALESCE(task_id,''), created_at
	          FROM chat_messages WHERE bot_id = ? AND seq > ? ORDER BY seq ASC`
	args := []any{botID, after}
	if limit > 0 {
		query += " LIMIT ?"
		args = append(args, limit)
	}
	rows, err := s.db.Query(query, args...)
	if err != nil {
		return nil, fmt.Errorf("chat messages: %w", err)
	}
	defer rows.Close()
	var out []ChatMessage
	for rows.Next() {
		var m ChatMessage
		if err := rows.Scan(&m.Seq, &m.BotID, &m.Role, &m.Text, &m.TaskID, &m.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan chat: %w", err)
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

// AgentWorkDir reads an assistant's bound workspace ("" = default).
func (s *Store) AgentWorkDir(agentID string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var dir sql.NullString
	err := s.db.QueryRow("SELECT work_dir FROM agents WHERE agent_id = ?", agentID).Scan(&dir)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("get agent work dir: %w", err)
	}
	return dir.String, nil
}

// AgentSetWorkDir binds (or clears) an assistant's workspace. The id must be
// a plain identifier: the legacy shared pool and path-like ids are refused.
func (s *Store) AgentSetWorkDir(agentID, workDir string) error {
	if agentID == "" || agentID == LegacySharedAgentID || len(agentID) > 80 {
		return fmt.Errorf("无效或保留的 agent_id")
	}
	for _, r := range agentID {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '_' || r == '-') {
			return fmt.Errorf("无效或保留的 agent_id")
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	now := nowMS()
	_, err := s.db.Exec(
		`INSERT INTO agents (agent_id, name, work_dir, created_at, updated_at)
		 VALUES (?, '', ?, ?, ?)
		 ON CONFLICT(agent_id) DO UPDATE SET work_dir = excluded.work_dir, updated_at = excluded.updated_at`,
		agentID, nullString(workDir), now, now)
	if err != nil {
		return fmt.Errorf("set agent work dir: %w", err)
	}
	return nil
}

// ChatDelete removes feed rows by seq for one bot.
func (s *Store) ChatDelete(botID string, seqs []int64) (int64, error) {
	if len(seqs) == 0 {
		return 0, nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	placeholders := make([]string, len(seqs))
	args := make([]any, 0, len(seqs)+1)
	args = append(args, botID)
	for i, seq := range seqs {
		placeholders[i] = "?"
		args = append(args, seq)
	}
	res, err := s.db.Exec(
		"DELETE FROM chat_messages WHERE bot_id = ? AND seq IN ("+strings.Join(placeholders, ",")+")",
		args...)
	if err != nil {
		return 0, fmt.Errorf("delete chat messages: %w", err)
	}
	n, _ := res.RowsAffected()
	return n, nil
}

// MemoryMigrate moves one legacy shared fact to the given agent.
func (s *Store) MemoryMigrate(agentID, id string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec(
		"UPDATE memories SET agent_id = ?, updated_at = ? WHERE id = ? AND agent_id = ?",
		agentID, nowMS(), id, LegacySharedAgentID)
	if err != nil {
		return false, fmt.Errorf("migrate memory: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// ModelProfile is one named model configuration (no key material).
type ModelProfile struct {
	ID            string `json:"id"`
	Provider      string `json:"provider"`
	Model         string `json:"model"`
	BaseURL       string `json:"base_url,omitempty"`
	Label         string `json:"label,omitempty"`
	ContextWindow int64  `json:"context_window,omitempty"`
	CreatedAt     int64  `json:"created_at"`
}

// ModelProfileList returns profiles newest first.
func (s *Store) ModelProfileList() ([]ModelProfile, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	rows, err := s.db.Query(
		`SELECT id,provider,model,COALESCE(base_url,''),COALESCE(label,''),
		        COALESCE(context_window,0),created_at
		   FROM model_profiles ORDER BY created_at DESC`)
	if err != nil {
		return nil, fmt.Errorf("list model profiles: %w", err)
	}
	defer rows.Close()
	var out []ModelProfile
	for rows.Next() {
		var p ModelProfile
		if err := rows.Scan(&p.ID, &p.Provider, &p.Model, &p.BaseURL, &p.Label,
			&p.ContextWindow, &p.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan model profile: %w", err)
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// ModelProfileUpsert writes one profile by id.
func (s *Store) ModelProfileUpsert(p ModelProfile) (ModelProfile, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if p.ID == "" {
		p.ID = newID()
	}
	if p.CreatedAt == 0 {
		p.CreatedAt = nowMS()
	}
	_, err := s.db.Exec(
		`INSERT INTO model_profiles (id,provider,model,base_url,label,context_window,created_at)
		 VALUES (?,?,?,?,?,?,?)
		 ON CONFLICT(id) DO UPDATE SET
		   provider=excluded.provider, model=excluded.model, base_url=excluded.base_url,
		   label=excluded.label,
		   context_window=COALESCE(excluded.context_window, model_profiles.context_window)`,
		p.ID, p.Provider, p.Model, nullString(p.BaseURL), nullString(p.Label),
		nullInt64(p.ContextWindow), p.CreatedAt)
	if err != nil {
		return ModelProfile{}, fmt.Errorf("upsert model profile: %w", err)
	}
	return p, nil
}

// ---------------------------------------------------------------------------
// Collaboration (groups, messages, assignments)
// ---------------------------------------------------------------------------

// CollabMember is one group member.
type CollabMember struct {
	ActorType string `json:"actorType"`
	ActorID   string `json:"id"`
	Name      string `json:"name"`
	Role      string `json:"role"`
	Status    string `json:"status"`
}

// CollabMessage is one group chat message.
type CollabMessage struct {
	ID         string `json:"id"`
	Sequence   int64  `json:"sequence"`
	SenderType string `json:"senderType"`
	SenderID   string `json:"senderId"`
	Body       string `json:"body"`
	CreatedAt  int64  `json:"createdAt"`
}

// CollabAssignment is one delegated task in a group.
type CollabAssignment struct {
	ID            string `json:"id"`
	GroupID       string `json:"groupId"`
	Title         string `json:"title"`
	AssignedToID  string `json:"assignedToId"`
	AssignedTo    string `json:"assignedTo"`
	CreatedBy     string `json:"createdBy"`
	Status        string `json:"status"`
	TaskID        string `json:"taskId,omitempty"`
	CanCancel     bool   `json:"canCancel"`
	CanResume     bool   `json:"canResume"`
	ContextAccess string `json:"contextAccess"`
	CreatedAt     int64  `json:"createdAt"`
}

// CollabGroup is one assistant group with its members and messages.
type CollabGroup struct {
	ID        string             `json:"id"`
	Title     string             `json:"title"`
	OwnerUser string             `json:"ownerUserId"`
	Revision  int64              `json:"revision"`
	Members   []CollabMember     `json:"members"`
	Messages  []CollabMessage    `json:"messages"`
	Tasks     []CollabAssignment `json:"tasks"`
}

// CollabCreateGroup creates a group with the given assistants as members.
func (s *Store) CollabCreateGroup(ownerUser, title string, assistantIDs []string, idemKey string) (CollabGroup, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := nowMS()
	g := CollabGroup{ID: newID(), Title: title, OwnerUser: ownerUser, Revision: 1, Members: []CollabMember{}, Messages: []CollabMessage{}, Tasks: []CollabAssignment{}}
	tx, err := s.db.Begin()
	if err != nil {
		return CollabGroup{}, fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback()
	if _, err := tx.Exec(
		`INSERT INTO collab_groups (id,owner_user_id,title,revision,idempotency_key,created_at,updated_at)
		 VALUES (?,?,?,?,?,?,?)`,
		g.ID, ownerUser, title, 1, idemKey, now, now); err != nil {
		return CollabGroup{}, fmt.Errorf("insert group: %w", err)
	}
	members := append([]string{"user:" + ownerUser}, assistantIDs...)
	for i, m := range members {
		actorType, actorID := "user", ownerUser
		role := "owner"
		if i > 0 {
			actorType, actorID, role = "assistant", m, "member"
		}
		if _, err := tx.Exec(
			`INSERT INTO collab_group_members (group_id,actor_type,actor_id,role,status,created_at)
			 VALUES (?,?,?,?,?,?)`,
			g.ID, actorType, actorID, role, "active", now); err != nil {
			return CollabGroup{}, fmt.Errorf("insert member: %w", err)
		}
	}
	if _, err := tx.Exec(
		`INSERT INTO collab_events (group_id,event_type,payload,created_at) VALUES (?,?,?,?)`,
		g.ID, "group_created", "{}", now); err != nil {
		return CollabGroup{}, fmt.Errorf("insert event: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return CollabGroup{}, fmt.Errorf("commit: %w", err)
	}
	return s.collabGroupLocked(g.ID)
}

// CollabGroups lists groups newest first with members and tasks.
func (s *Store) CollabGroups(ownerUser string) ([]CollabGroup, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	rows, err := s.db.Query(
		`SELECT id FROM collab_groups WHERE owner_user_id = ? ORDER BY updated_at DESC`, ownerUser)
	if err != nil {
		return nil, fmt.Errorf("list groups: %w", err)
	}
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return nil, fmt.Errorf("scan group id: %w", err)
		}
		ids = append(ids, id)
	}
	rows.Close()
	out := make([]CollabGroup, 0, len(ids))
	for _, id := range ids {
		g, err := s.collabGroupLocked(id)
		if err != nil {
			return nil, err
		}
		out = append(out, g)
	}
	return out, nil
}

// CollabGroup reads one group with members, messages and assignments.
func (s *Store) CollabGroup(id string) (CollabGroup, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.collabGroupLocked(id)
}

func (s *Store) collabGroupLocked(id string) (CollabGroup, error) {
	g := CollabGroup{
		Members:  []CollabMember{},
		Messages: []CollabMessage{},
		Tasks:    []CollabAssignment{},
	}
	if err := s.db.QueryRow(
		`SELECT id,title,owner_user_id,revision FROM collab_groups WHERE id = ?`, id,
	).Scan(&g.ID, &g.Title, &g.OwnerUser, &g.Revision); err != nil {
		return CollabGroup{}, fmt.Errorf("read group: %w", err)
	}
	rows, err := s.db.Query(
		`SELECT actor_type,actor_id,role,status FROM collab_group_members WHERE group_id = ? ORDER BY created_at ASC`, id)
	if err != nil {
		return CollabGroup{}, fmt.Errorf("list members: %w", err)
	}
	for rows.Next() {
		var m CollabMember
		if err := rows.Scan(&m.ActorType, &m.ActorID, &m.Role, &m.Status); err != nil {
			rows.Close()
			return CollabGroup{}, fmt.Errorf("scan member: %w", err)
		}
		m.Name = m.ActorID
		g.Members = append(g.Members, m)
	}
	rows.Close()
	msgs, err := s.db.Query(
		`SELECT id,sequence,sender_type,sender_id,body,created_at FROM collab_messages
		 WHERE group_id = ? ORDER BY sequence ASC LIMIT 200`, id)
	if err != nil {
		return CollabGroup{}, fmt.Errorf("list messages: %w", err)
	}
	for msgs.Next() {
		var m CollabMessage
		if err := msgs.Scan(&m.ID, &m.Sequence, &m.SenderType, &m.SenderID, &m.Body, &m.CreatedAt); err != nil {
			msgs.Close()
			return CollabGroup{}, fmt.Errorf("scan message: %w", err)
		}
		g.Messages = append(g.Messages, m)
	}
	msgs.Close()
	tasks, err := s.db.Query(
		`SELECT id,title,assignee_agent,created_by,status,COALESCE(task_id,''),created_at
		 FROM collab_assignments WHERE group_id = ? ORDER BY created_at DESC LIMIT 100`, id)
	if err != nil {
		return CollabGroup{}, fmt.Errorf("list assignments: %w", err)
	}
	for tasks.Next() {
		var a CollabAssignment
		if err := tasks.Scan(&a.ID, &a.Title, &a.AssignedToID, &a.CreatedBy, &a.Status, &a.TaskID, &a.CreatedAt); err != nil {
			tasks.Close()
			return CollabGroup{}, fmt.Errorf("scan assignment: %w", err)
		}
		a.GroupID = id
		a.AssignedTo = a.AssignedToID
		a.ContextAccess = "active"
		a.CanCancel = a.Status == "pending" || a.Status == "running"
		g.Tasks = append(g.Tasks, a)
	}
	tasks.Close()
	return g, nil
}

// CollabSendMessage appends a group message and bumps the group revision.
func (s *Store) CollabSendMessage(groupID, senderType, senderID, body, idemKey string) (CollabMessage, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := nowMS()
	var seq int64
	if err := s.db.QueryRow(
		"SELECT COALESCE(MAX(sequence),0)+1 FROM collab_messages WHERE group_id = ?", groupID).Scan(&seq); err != nil {
		return CollabMessage{}, fmt.Errorf("allocate seq: %w", err)
	}
	m := CollabMessage{ID: newID(), Sequence: seq, SenderType: senderType, SenderID: senderID, Body: body, CreatedAt: now}
	if _, err := s.db.Exec(
		`INSERT INTO collab_messages (id,group_id,sequence,sender_type,sender_id,body,idempotency_key,created_at)
		 VALUES (?,?,?,?,?,?,?,?)`,
		m.ID, groupID, seq, senderType, senderID, body, idemKey, now); err != nil {
		return CollabMessage{}, fmt.Errorf("insert message: %w", err)
	}
	_, _ = s.db.Exec("UPDATE collab_groups SET revision = revision + 1, updated_at = ? WHERE id = ?", now, groupID)
	_, _ = s.db.Exec(
		`INSERT INTO collab_events (group_id,event_type,payload,created_at) VALUES (?,?,?,?)`,
		groupID, "message_sent", "{}", now)
	return m, nil
}

// CollabCreateAssignment records a delegated task in a group.
func (s *Store) CollabCreateAssignment(groupID, createdBy, assignee, title, idemKey string) (CollabAssignment, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := nowMS()
	a := CollabAssignment{
		ID: newID(), GroupID: groupID, Title: title, AssignedToID: assignee,
		AssignedTo: assignee, CreatedBy: createdBy, Status: "pending",
		CanCancel: true, ContextAccess: "active", CreatedAt: now,
	}
	if _, err := s.db.Exec(
		`INSERT INTO collab_assignments (id,group_id,created_by,assignee_agent,title,status,idempotency_key,created_at,updated_at)
		 VALUES (?,?,?,?,?,?,?,?,?)`,
		a.ID, groupID, createdBy, assignee, title, "pending", idemKey, now, now); err != nil {
		return CollabAssignment{}, fmt.Errorf("insert assignment: %w", err)
	}
	_, _ = s.db.Exec(
		`INSERT INTO collab_events (group_id,event_type,payload,created_at) VALUES (?,?,?,?)`,
		groupID, "assignment_created", "{}", now)
	return a, nil
}

// CollabSetAssignmentStatus moves an assignment to a new status.
func (s *Store) CollabSetAssignmentStatus(id, status string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec("UPDATE collab_assignments SET status = ?, updated_at = ? WHERE id = ?",
		status, nowMS(), id)
	if err != nil {
		return false, fmt.Errorf("update assignment: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// CollabEvents returns events after a sequence, oldest first.
func (s *Store) CollabEvents(after int64, limit int) ([]map[string]any, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if limit <= 0 || limit > 200 {
		limit = 200
	}
	rows, err := s.db.Query(
		`SELECT sequence,group_id,event_type,payload,created_at FROM collab_events
		 WHERE sequence > ? ORDER BY sequence ASC LIMIT ?`, after, limit)
	if err != nil {
		return nil, fmt.Errorf("list events: %w", err)
	}
	defer rows.Close()
	out := []map[string]any{}
	for rows.Next() {
		var seq int64
		var groupID, eventType, payload string
		var createdAt int64
		if err := rows.Scan(&seq, &groupID, &eventType, &payload, &createdAt); err != nil {
			return nil, fmt.Errorf("scan event: %w", err)
		}
		var decoded any
		_ = json.Unmarshal([]byte(payload), &decoded)
		out = append(out, map[string]any{
			"sequence": seq, "group_id": groupID, "type": eventType,
			"payload": decoded, "created_at": createdAt,
		})
	}
	return out, rows.Err()
}

// ToolCallsSince lists the tools started after a timestamp, oldest first.
// It backs the "teach a task" recorder: only tool names, never arguments.
func (s *Store) ToolCallsSince(sinceMS int64, limit int) ([]string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if limit <= 0 || limit > 200 {
		limit = 40
	}
	rows, err := s.db.Query(
		`SELECT payload FROM task_events WHERE kind = ? AND created_at >= ? ORDER BY created_at ASC LIMIT ?`,
		KindToolStarted, sinceMS, limit)
	if err != nil {
		return nil, fmt.Errorf("list tool calls: %w", err)
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var payload string
		if err := rows.Scan(&payload); err != nil {
			return nil, fmt.Errorf("scan tool call: %w", err)
		}
		var decoded struct {
			Tool string `json:"tool"`
		}
		if json.Unmarshal([]byte(payload), &decoded) == nil && decoded.Tool != "" {
			out = append(out, decoded.Tool)
		}
	}
	return out, rows.Err()
}

// FedPeer is one trusted federation peer.
type FedPeer struct {
	DeviceID  string `json:"device_id"`
	PublicKey string `json:"public_key_b64"`
	RevokedAt int64  `json:"revoked_at,omitempty"`
	EncKey    string `json:"enc_key_b64,omitempty"`
	AddedAt   int64  `json:"added_at"`
}

// FedRule is one standing sharing rule.
type FedRule struct {
	ID        string   `json:"id"`
	Peer      string   `json:"peer"`
	Fields    []string `json:"fields"`
	Mode      string   `json:"mode"`
	ExpiresAt int64    `json:"expires_at"`
	RevokedAt int64    `json:"revoked_at,omitempty"`
}

// FedEnvelope is one received sharing envelope.
type FedEnvelope struct {
	MessageID  string         `json:"message_id"`
	Sender     string         `json:"sender"`
	ReceivedAt int64          `json:"received_at"`
	ExpiresAt  int64          `json:"expires_at"`
	Fields     map[string]any `json:"fields"`
	Read       bool           `json:"read"`
}

// FedPeers lists federation peers.
func (s *Store) FedPeers() ([]FedPeer, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	rows, err := s.db.Query(
		`SELECT device_id,public_key_b64,COALESCE(revoked_at,0),COALESCE(enc_key_b64,''),added_at
		   FROM federation_peers ORDER BY added_at DESC`)
	if err != nil {
		return nil, fmt.Errorf("list peers: %w", err)
	}
	defer rows.Close()
	out := []FedPeer{}
	for rows.Next() {
		var p FedPeer
		if err := rows.Scan(&p.DeviceID, &p.PublicKey, &p.RevokedAt, &p.EncKey, &p.AddedAt); err != nil {
			return nil, fmt.Errorf("scan peer: %w", err)
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// FedRules lists standing sharing rules.
func (s *Store) FedRules() ([]FedRule, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	rows, err := s.db.Query(
		`SELECT id,peer,fields,mode,expires_at,COALESCE(revoked_at,0)
		   FROM federation_rules ORDER BY created_at DESC`)
	if err != nil {
		return nil, fmt.Errorf("list rules: %w", err)
	}
	defer rows.Close()
	out := []FedRule{}
	for rows.Next() {
		var r FedRule
		var fields string
		if err := rows.Scan(&r.ID, &r.Peer, &fields, &r.Mode, &r.ExpiresAt, &r.RevokedAt); err != nil {
			return nil, fmt.Errorf("scan rule: %w", err)
		}
		_ = json.Unmarshal([]byte(fields), &r.Fields)
		out = append(out, r)
	}
	return out, rows.Err()
}

// FedInbox lists received envelopes, newest first.
func (s *Store) FedInbox(limit int) ([]FedEnvelope, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if limit <= 0 || limit > 200 {
		limit = 200
	}
	rows, err := s.db.Query(
		`SELECT message_id,sender,received_at,expires_at,fields,COALESCE(read_at,0)
		   FROM federation_inbox ORDER BY received_at DESC LIMIT ?`, limit)
	if err != nil {
		return nil, fmt.Errorf("list inbox: %w", err)
	}
	defer rows.Close()
	out := []FedEnvelope{}
	for rows.Next() {
		var e FedEnvelope
		var fields string
		var readAt int64
		if err := rows.Scan(&e.MessageID, &e.Sender, &e.ReceivedAt, &e.ExpiresAt, &fields, &readAt); err != nil {
			return nil, fmt.Errorf("scan envelope: %w", err)
		}
		_ = json.Unmarshal([]byte(fields), &e.Fields)
		e.Read = readAt > 0
		out = append(out, e)
	}
	return out, rows.Err()
}

// FedMarkRead marks one envelope read.
func (s *Store) FedMarkRead(messageID string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec("UPDATE federation_inbox SET read_at = ? WHERE message_id = ? AND read_at IS NULL",
		nowMS(), messageID)
	if err != nil {
		return false, fmt.Errorf("mark read: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// FedRevokeRule revokes one standing rule.
func (s *Store) FedRevokeRule(id string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec("UPDATE federation_rules SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL",
		nowMS(), id)
	if err != nil {
		return false, fmt.Errorf("revoke rule: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// Project is one personal workspace.
type Project struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	RootDir    string `json:"root_dir"`
	CreatedAt  int64  `json:"created_at"`
	UpdatedAt  int64  `json:"updated_at"`
	ArchivedAt int64  `json:"archived_at,omitempty"`
}

// ProjectDoc is one shared context document.
type ProjectDoc struct {
	ID        string `json:"id"`
	ProjectID string `json:"project_id"`
	Title     string `json:"title"`
	Body      string `json:"body"`
	UpdatedAt int64  `json:"updated_at"`
}

// ProjectList returns projects, archived included when all is true.
func (s *Store) ProjectList(all bool) ([]Project, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	query := "SELECT id,name,root_dir,created_at,updated_at,COALESCE(archived_at,0) FROM projects"
	if !all {
		query += " WHERE archived_at IS NULL"
	}
	query += " ORDER BY created_at DESC"
	rows, err := s.db.Query(query)
	if err != nil {
		return nil, fmt.Errorf("list projects: %w", err)
	}
	defer rows.Close()
	out := []Project{}
	for rows.Next() {
		var p Project
		if err := rows.Scan(&p.ID, &p.Name, &p.RootDir, &p.CreatedAt, &p.UpdatedAt, &p.ArchivedAt); err != nil {
			return nil, fmt.Errorf("scan project: %w", err)
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// ProjectCreate adds a project; a duplicate name is refused.
func (s *Store) ProjectCreate(name, rootDir string) (Project, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := nowMS()
	p := Project{ID: newID(), Name: name, RootDir: rootDir, CreatedAt: now, UpdatedAt: now}
	if _, err := s.db.Exec(
		"INSERT INTO projects (id,name,root_dir,created_at,updated_at) VALUES (?,?,?,?,?)",
		p.ID, p.Name, p.RootDir, p.CreatedAt, p.UpdatedAt); err != nil {
		return Project{}, fmt.Errorf("create project: %w", err)
	}
	return p, nil
}

// ProjectGet reads one project by id or name.
func (s *Store) ProjectGet(idOrName string) (Project, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var p Project
	err := s.db.QueryRow(`SELECT id,name,root_dir,created_at,updated_at,COALESCE(archived_at,0)
		FROM projects WHERE id = ? OR name = ? LIMIT 1`, idOrName, idOrName).
		Scan(&p.ID, &p.Name, &p.RootDir, &p.CreatedAt, &p.UpdatedAt, &p.ArchivedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return Project{}, nil
	}
	if err != nil {
		return Project{}, fmt.Errorf("get project: %w", err)
	}
	return p, nil
}

// ProjectArchive archives or restores a project.
func (s *Store) ProjectArchive(id string, archived bool) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var value any
	if archived {
		value = nowMS()
	} else {
		value = nil
	}
	res, err := s.db.Exec(`UPDATE projects SET archived_at = ?, updated_at = ? WHERE id = ?`, value, nowMS(), id)
	if err != nil {
		return false, fmt.Errorf("archive project: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// ProjectAssign pins a task to a project. The decision is deterministic and
// made by the API layer; this method only persists it.
func (s *Store) ProjectAssign(taskID, projectID string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec(`UPDATE tasks SET project_id = ?, updated_at = ? WHERE id = ?`,
		nullString(projectID), nowMS(), taskID)
	if err != nil {
		return false, fmt.Errorf("assign project: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// ProjectBoard groups tasks by project and state.
func (s *Store) ProjectBoard() (map[string]any, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	projectRows, err := s.db.Query(`SELECT id,name,root_dir,created_at,updated_at,COALESCE(archived_at,0)
		FROM projects ORDER BY created_at DESC`)
	if err != nil {
		return nil, fmt.Errorf("list projects: %w", err)
	}
	var projects []Project
	for projectRows.Next() {
		var p Project
		if err := projectRows.Scan(&p.ID, &p.Name, &p.RootDir, &p.CreatedAt, &p.UpdatedAt, &p.ArchivedAt); err != nil {
			projectRows.Close()
			return nil, err
		}
		projects = append(projects, p)
	}
	perr := projectRows.Err()
	projectRows.Close()
	if perr != nil {
		return nil, perr
	}
	rows, err := s.db.Query(`SELECT COALESCE(project_id,''),state,COUNT(*) FROM tasks GROUP BY project_id,state`)
	if err != nil {
		return nil, fmt.Errorf("project board: %w", err)
	}
	defer rows.Close()
	counts := map[string]map[string]int{}
	for rows.Next() {
		var projectID, state string
		var n int
		if err := rows.Scan(&projectID, &state, &n); err != nil {
			return nil, err
		}
		if counts[projectID] == nil {
			counts[projectID] = map[string]int{}
		}
		counts[projectID][state] = n
	}
	return map[string]any{"projects": projects, "counts": counts}, rows.Err()
}

// ProjectDocs lists one project's documents.
func (s *Store) ProjectDocs(projectID string) ([]ProjectDoc, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	rows, err := s.db.Query(
		"SELECT id,project_id,title,body,updated_at FROM project_docs WHERE project_id = ? ORDER BY title ASC", projectID)
	if err != nil {
		return nil, fmt.Errorf("list project docs: %w", err)
	}
	defer rows.Close()
	out := []ProjectDoc{}
	for rows.Next() {
		var d ProjectDoc
		if err := rows.Scan(&d.ID, &d.ProjectID, &d.Title, &d.Body, &d.UpdatedAt); err != nil {
			return nil, fmt.Errorf("scan project doc: %w", err)
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

// ProjectDocSave upserts a document by (project, title).
func (s *Store) ProjectDocSave(projectID, title, body string) (ProjectDoc, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := nowMS()
	var existing string
	err := s.db.QueryRow(
		"SELECT id FROM project_docs WHERE project_id = ? AND title = ?", projectID, title).Scan(&existing)
	if errors.Is(err, sql.ErrNoRows) {
		existing = newID()
		if _, err := s.db.Exec(
			"INSERT INTO project_docs (id,project_id,title,body,updated_at) VALUES (?,?,?,?,?)",
			existing, projectID, title, body, now); err != nil {
			return ProjectDoc{}, fmt.Errorf("create project doc: %w", err)
		}
	} else if err != nil {
		return ProjectDoc{}, fmt.Errorf("find project doc: %w", err)
	} else if _, err := s.db.Exec(
		"UPDATE project_docs SET body = ?, updated_at = ? WHERE id = ?", body, now, existing); err != nil {
		return ProjectDoc{}, fmt.Errorf("update project doc: %w", err)
	}
	return ProjectDoc{ID: existing, ProjectID: projectID, Title: title, Body: body, UpdatedAt: now}, nil
}

// ProjectDocRemove deletes a document by (project, title).
func (s *Store) ProjectDocRemove(projectID, title string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec("DELETE FROM project_docs WHERE project_id = ? AND title = ?", projectID, title)
	if err != nil {
		return false, fmt.Errorf("delete project doc: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// Suggestion is one proactive suggestion.
type Suggestion struct {
	ID        string `json:"id"`
	Source    string `json:"source"`
	Title     string `json:"title"`
	Detail    string `json:"detail"`
	Risk      string `json:"risk"`
	Reason    string `json:"reason"`
	Status    string `json:"status"`
	CreatedAt int64  `json:"created_at"`
}

// SuggestionList returns pending suggestions newest first.
func (s *Store) SuggestionList(status string, limit int) ([]Suggestion, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if status == "" {
		status = "pending"
	}
	if limit <= 0 || limit > 200 {
		limit = 200
	}
	rows, err := s.db.Query(
		`SELECT id,source,title,detail,risk,reason,status,created_at FROM suggestions
		 WHERE status = ? ORDER BY created_at DESC LIMIT ?`, status, limit)
	if err != nil {
		return nil, fmt.Errorf("list suggestions: %w", err)
	}
	defer rows.Close()
	out := []Suggestion{}
	for rows.Next() {
		var sg Suggestion
		if err := rows.Scan(&sg.ID, &sg.Source, &sg.Title, &sg.Detail, &sg.Risk, &sg.Reason, &sg.Status, &sg.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan suggestion: %w", err)
		}
		out = append(out, sg)
	}
	return out, rows.Err()
}

// SuggestionDecide marks a suggestion accepted or dismissed.
func (s *Store) SuggestionDecide(id, decision string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	status := "dismissed"
	if decision == "accept" {
		status = "accepted"
	}
	res, err := s.db.Exec(
		"UPDATE suggestions SET status = ?, decided_at = ? WHERE id = ? AND status = 'pending'",
		status, nowMS(), id)
	if err != nil {
		return false, fmt.Errorf("decide suggestion: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// Notification is one pending host notification.
type Notification struct {
	ID        string `json:"id"`
	Kind      string `json:"kind"`
	RefID     string `json:"ref_id,omitempty"`
	Title     string `json:"title"`
	Body      string `json:"body"`
	CreatedAt int64  `json:"created_at"`
}

// PendingNotifications lists unacknowledged notifications newest first.
func (s *Store) PendingNotifications(limit int) ([]Notification, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if limit <= 0 || limit > 200 {
		limit = 20
	}
	rows, err := s.db.Query(
		`SELECT id,kind,COALESCE(ref_id,''),title,body,created_at FROM notifications
		 WHERE ack_at IS NULL ORDER BY created_at DESC LIMIT ?`, limit)
	if err != nil {
		return nil, fmt.Errorf("pending notifications: %w", err)
	}
	defer rows.Close()
	out := []Notification{}
	for rows.Next() {
		var n Notification
		if err := rows.Scan(&n.ID, &n.Kind, &n.RefID, &n.Title, &n.Body, &n.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan notification: %w", err)
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

// AckNotifications marks the given ids acknowledged.
func (s *Store) AckNotifications(ids []string) (int64, error) {
	if len(ids) == 0 {
		return 0, nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	placeholders := make([]string, len(ids))
	args := make([]any, 0, len(ids)+1)
	args = append(args, nowMS())
	for i, id := range ids {
		placeholders[i] = "?"
		args = append(args, id)
	}
	res, err := s.db.Exec(
		"UPDATE notifications SET ack_at = ? WHERE id IN ("+strings.Join(placeholders, ",")+") AND ack_at IS NULL",
		args...)
	if err != nil {
		return 0, fmt.Errorf("ack notifications: %w", err)
	}
	n, _ := res.RowsAffected()
	return n, nil
}

// Todo is one task-scoped checklist item.
type Todo struct {
	ID      string `json:"id"`
	Content string `json:"content"`
	Status  string `json:"status"`
}

// TodoAdd appends one item.
func (s *Store) TodoAdd(taskID, content string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := nowMS()
	id := newID()
	if _, err := s.db.Exec(
		`INSERT INTO agent_todos (id,task_id,content,status,created_at,updated_at) VALUES (?,?,?,?,?,?)`,
		id, taskID, content, "pending", now, now); err != nil {
		return "", fmt.Errorf("add todo: %w", err)
	}
	return id, nil
}

// TodoSetStatus moves one item; false means the id is not in this task.
func (s *Store) TodoSetStatus(taskID, id, status string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec(
		"UPDATE agent_todos SET status = ?, updated_at = ? WHERE task_id = ? AND id = ?",
		status, nowMS(), taskID, id)
	if err != nil {
		return false, fmt.Errorf("update todo: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// Todos lists a task's checklist.
func (s *Store) Todos(taskID string) ([]Todo, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	rows, err := s.db.Query(
		"SELECT id,content,status FROM agent_todos WHERE task_id = ? ORDER BY created_at ASC", taskID)
	if err != nil {
		return nil, fmt.Errorf("list todos: %w", err)
	}
	defer rows.Close()
	out := []Todo{}
	for rows.Next() {
		var t Todo
		if err := rows.Scan(&t.ID, &t.Content, &t.Status); err != nil {
			return nil, fmt.Errorf("scan todo: %w", err)
		}
		out = append(out, t)
	}
	return out, rows.Err()
}

// GoalStart archives the previous goal and records a new one.
func (s *Store) GoalStart(taskID, statement string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := nowMS()
	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback()
	if _, err := tx.Exec(
		"UPDATE agent_goals SET status = 'archived', updated_at = ? WHERE task_id = ? AND status = 'active'",
		now, taskID); err != nil {
		return fmt.Errorf("archive goal: %w", err)
	}
	if _, err := tx.Exec(
		`INSERT INTO agent_goals (id,task_id,statement,notes,status,created_at,updated_at) VALUES (?,?,?,?,'active',?,?)`,
		newID(), taskID, statement, "", now, now); err != nil {
		return fmt.Errorf("insert goal: %w", err)
	}
	return tx.Commit()
}

// GoalActive reads the active goal; ok=false means none.
func (s *Store) GoalActive(taskID string) (statement, notes string, ok bool, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	err = s.db.QueryRow(
		"SELECT statement,notes FROM agent_goals WHERE task_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1",
		taskID).Scan(&statement, &notes)
	if errors.Is(err, sql.ErrNoRows) {
		return "", "", false, nil
	}
	if err != nil {
		return "", "", false, fmt.Errorf("read goal: %w", err)
	}
	return statement, notes, true, nil
}

// GoalUpdateNotes records progress on the active goal.
func (s *Store) GoalUpdateNotes(taskID, notes string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec(
		"UPDATE agent_goals SET notes = ?, updated_at = ? WHERE task_id = ? AND status = 'active'",
		notes, nowMS(), taskID)
	if err != nil {
		return false, fmt.Errorf("update goal: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// GoalArchive archives the active goal.
func (s *Store) GoalArchive(taskID string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec(
		"UPDATE agent_goals SET status = 'archived', updated_at = ? WHERE task_id = ? AND status = 'active'",
		nowMS(), taskID)
	if err != nil {
		return false, fmt.Errorf("archive goal: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// CompactChat deletes the given feed rows and writes one summary row at the
// last compacted seq (role "event"), so the summary sits where the removed
// messages were rather than jumping to the end of the feed.
func (s *Store) CompactChat(botID string, seqs []int64, summary string) error {
	if len(seqs) == 0 {
		return nil
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	unique := make([]int64, 0, len(seqs))
	seen := map[int64]bool{}
	for _, seq := range seqs {
		if seq > 0 && !seen[seq] {
			seen[seq] = true
			unique = append(unique, seq)
		}
	}
	if len(unique) == 0 {
		return nil
	}
	anchor := unique[0]
	for _, seq := range unique {
		if seq > anchor {
			anchor = seq
		}
	}
	tx, err := s.db.Begin()
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback()
	placeholders := make([]string, len(unique))
	args := make([]any, 0, len(unique)+1)
	args = append(args, botID)
	for i, seq := range unique {
		placeholders[i] = "?"
		args = append(args, seq)
	}
	if _, err := tx.Exec(
		"DELETE FROM chat_messages WHERE bot_id = ? AND seq IN ("+strings.Join(placeholders, ",")+")",
		args...); err != nil {
		return fmt.Errorf("delete compacted rows: %w", err)
	}
	if _, err := tx.Exec(
		`INSERT INTO chat_messages (seq, bot_id, role, text, task_id, created_at) VALUES (?,?,?,?,?,?)`,
		anchor, botID, "event", summary, nil, nowMS()); err != nil {
		return fmt.Errorf("insert summary: %w", err)
	}
	return tx.Commit()
}

// FedPeerKey reads a peer's Ed25519 public key ("" when unknown/revoked).
func (s *Store) FedPeerKey(deviceID string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var key string
	err := s.db.QueryRow(
		"SELECT public_key_b64 FROM federation_peers WHERE device_id = ? AND revoked_at IS NULL",
		deviceID).Scan(&key)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("read peer key: %w", err)
	}
	return key, nil
}

// FedPeerEncKey reads a peer's X25519 public key ("" when absent).
func (s *Store) FedPeerEncKey(deviceID string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var key sql.NullString
	err := s.db.QueryRow(
		"SELECT enc_key_b64 FROM federation_peers WHERE device_id = ? AND revoked_at IS NULL",
		deviceID).Scan(&key)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("read peer enc key: %w", err)
	}
	return key.String, nil
}

// FedMarkSeen records a message id; false means it was already seen.
func (s *Store) FedMarkSeen(messageID string, nowMS int64) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec(
		"INSERT OR IGNORE INTO federation_seen (message_id, seen_at) VALUES (?,?)", messageID, nowMS)
	if err != nil {
		return false, fmt.Errorf("mark seen: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// FedInsertInbox stores a received envelope.
func (s *Store) FedInsertInbox(messageID, sender string, receivedAt, expiresAt int64, fields string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, err := s.db.Exec(
		`INSERT INTO federation_inbox (message_id,sender,received_at,expires_at,fields) VALUES (?,?,?,?,?)`,
		messageID, sender, receivedAt, expiresAt, fields); err != nil {
		return fmt.Errorf("insert inbox: %w", err)
	}
	return nil
}

type scanner interface {
	Scan(dest ...any) error
}

func scanTask(row scanner) (Task, error) {
	var (
		task         Task
		state        string
		sessionID    sql.NullString
		lastError    sql.NullString
		result       sql.NullString
		botID        sql.NullString
		workDir      sql.NullString
		modelProfile sql.NullString
		projectID    sql.NullString
	)
	if err := row.Scan(&task.ID, &task.Title, &task.Prompt, &state, &task.Seq, &task.StepSeq,
		&sessionID, &lastError, &result, &botID, &workDir, &modelProfile, &projectID,
		&task.CreatedAt, &task.UpdatedAt); err != nil {
		return Task{}, err
	}
	parsed, err := ParseState(state)
	if err != nil {
		return Task{}, err
	}
	task.State = parsed
	task.SessionID = sessionID.String
	task.LastError = lastError.String
	task.Result = result.String
	task.BotID = botID.String
	task.WorkDir = workDir.String
	task.ModelProfile = modelProfile.String
	task.ProjectID = projectID.String
	return task, nil
}

func nullString(v string) any {
	if v == "" {
		return nil
	}
	return v
}

func nowMS() int64 { return time.Now().UnixMilli() }

// newID returns a time-ordered id: the same shape as the Rust side's UUIDv7
// string, without pulling in a uuid dependency.
func newID() string {
	now := time.Now()
	var buf [16]byte
	ms := now.UnixMilli()
	buf[0] = byte(ms >> 40)
	buf[1] = byte(ms >> 32)
	buf[2] = byte(ms >> 24)
	buf[3] = byte(ms >> 16)
	buf[4] = byte(ms >> 8)
	buf[5] = byte(ms)
	if _, err := rand.Read(buf[6:]); err != nil {
		// A weak random tail only weakens the id's uniqueness, never its
		// ordering; a failure here must not take the write path down.
		for i := 6; i < len(buf); i++ {
			buf[i] = byte(now.Nanosecond() >> (8 * (i - 6)))
		}
	}
	// Version 7 in the high nibble, variant in the two high bits.
	buf[6] = (buf[6] & 0x0f) | 0x70
	buf[8] = (buf[8] & 0x3f) | 0x80
	return hex.EncodeToString(buf[:8]) + "-" +
		hex.EncodeToString(buf[8:10]) + "-" +
		hex.EncodeToString(buf[10:12]) + "-" +
		hex.EncodeToString(buf[12:14]) + "-" +
		hex.EncodeToString(buf[14:])
}

// NewID exposes the id generator for callers that need one before writing.
func NewID() string { return newID() }
