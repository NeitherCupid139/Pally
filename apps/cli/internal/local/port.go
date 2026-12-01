package local

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"time"

	_ "modernc.org/sqlite"
)

// portTables are the rows that can move between the Rust and local CLIs.
// Secrets, ipc.key and session transcripts are deliberately excluded.
var portTables = []string{
	"tasks", "task_events", "runs", "run_steps", "idempotency", "souls",
	"usage_records", "memories", "scheduled_tasks", "agents", "prefs",
	"chat_messages", "model_profiles", "projects", "project_docs",
	"suggestions", "notifications", "collab_groups", "collab_group_members",
	"collab_messages", "collab_assignments", "collab_events", "collab_previews",
	"federation_peers", "federation_inbox", "federation_rules", "federation_seen",
}

type snapshot struct {
	Version int                         `json:"version"`
	Tables  map[string][]map[string]any `json:"tables"`
}

func openSource(path string) (*sql.DB, error) {
	if _, err := os.Stat(path); err != nil {
		return nil, fmt.Errorf("打开数据库失败：%w", err)
	}
	db, err := sql.Open("sqlite", "file:"+path+"?mode=ro")
	if err != nil {
		return nil, err
	}
	return db, db.Ping()
}

func normalize(v any) any {
	switch value := v.(type) {
	case []byte:
		return string(value)
	case time.Time:
		return value.UnixMilli()
	default:
		return v
	}
}

// Export writes a JSON snapshot of portable tables.
func Export(sourcePath, outPath string) error {
	db, err := openSource(sourcePath)
	if err != nil {
		return err
	}
	defer db.Close()
	snap := snapshot{Version: 1, Tables: map[string][]map[string]any{}}
	for _, table := range portTables {
		rows, err := db.Query("SELECT * FROM " + table)
		if err != nil {
			continue // the source may be an older schema
		}
		cols, _ := rows.Columns()
		var output []map[string]any
		for rows.Next() {
			values := make([]any, len(cols))
			ptrs := make([]any, len(cols))
			for i := range values {
				ptrs[i] = &values[i]
			}
			if err := rows.Scan(ptrs...); err != nil {
				rows.Close()
				return err
			}
			row := map[string]any{}
			for i, col := range cols {
				row[col] = normalize(values[i])
			}
			output = append(output, row)
		}
		err = rows.Err()
		rows.Close()
		if err != nil {
			return err
		}
		if len(output) > 0 {
			snap.Tables[table] = output
		}
	}
	data, err := json.MarshalIndent(snap, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(outPath, append(data, '\n'), 0o600)
}

// Import merges a JSON snapshot into the destination database. Existing rows
// with the same primary key are replaced; unknown columns are ignored.
func Import(dest *sql.DB, inPath string) (int, error) {
	data, err := os.ReadFile(inPath)
	if err != nil {
		return 0, err
	}
	var snap snapshot
	if err := json.Unmarshal(data, &snap); err != nil {
		return 0, err
	}
	if snap.Version > 1 {
		return 0, fmt.Errorf("快照版本高于本机支持范围")
	}
	imported := 0
	tx, err := dest.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	for table, rows := range snap.Tables {
		columns, err := destColumns(tx, table)
		if err != nil || len(columns) == 0 {
			continue
		}
		allowed := map[string]bool{}
		for _, c := range columns {
			allowed[c] = true
		}
		for _, row := range rows {
			var names []string
			var values []any
			for k, v := range row {
				if allowed[k] {
					names = append(names, k)
					values = append(values, v)
				}
			}
			if len(names) == 0 {
				continue
			}
			placeholders := ""
			for i := range names {
				if i > 0 {
					placeholders += ","
				}
				placeholders += "?"
			}
			query := fmt.Sprintf("INSERT OR REPLACE INTO %s (%s) VALUES (%s)", table,
				joinColumns(names), placeholders)
			if _, err := tx.Exec(query, values...); err != nil {
				return imported, fmt.Errorf("import %s: %w", table, err)
			}
			imported++
		}
	}
	return imported, tx.Commit()
}

func joinColumns(names []string) string {
	out := ""
	for i, name := range names {
		if i > 0 {
			out += ","
		}
		out += name
	}
	return out
}

func destColumns(tx *sql.Tx, table string) ([]string, error) {
	rows, err := tx.Query("PRAGMA table_info(" + table + ")")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var cid int
		var name, typ string
		var notNull, pk int
		var dflt any
		if err := rows.Scan(&cid, &name, &typ, &notNull, &dflt, &pk); err != nil {
			return nil, err
		}
		out = append(out, name)
	}
	return out, rows.Err()
}
