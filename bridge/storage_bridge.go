// [INPUT]: 依赖 database/sql、ncruces/go-sqlite3/driver 与 nsgo-tsx/pkg/tsx 的函数注册能力
// [OUTPUT]: 向 TSX 注册 pally/storage 的 loadState、saveState、appendReviewLog，实现应用托管目录内 SQLite + 真实 .mdx 文件双层落盘
// [POS]: bridge 包的本地持久化边界。数据严格托管在应用专属数据目录（不暴露用户自选目录），SQLite 存储结构化工作区状态、批注线程与 FSRS 复习日志，同时将每章正文同步落盘为独立 .mdx 文件。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package bridge

import (
	"context"
	"database/sql"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	_ "github.com/ncruces/go-sqlite3/driver"
	"github.com/nsgo-dev/nsgo-tsx/pkg/tsx"
)

type chapterMDXFile struct {
	NotebookID string `json:"notebookId"`
	ChapterID  string `json:"chapterId"`
	Content    string `json:"content"`
}

type loadedWorkspaceState struct {
	StateJSON string            `json:"stateJson"`
	Chapters  map[string]string `json:"chapters"`
}

type reviewLogDTO struct {
	CardID     string  `json:"cardId"`
	Rating     int     `json:"rating"`
	State      int     `json:"state"`
	Stability  float64 `json:"stability"`
	Difficulty float64 `json:"difficulty"`
	ReviewedAt int64   `json:"reviewedAt"`
}

var (
	storageMu     sync.Mutex
	storageDB     *sql.DB
	storageDir    string
	safeIDPattern = regexp.MustCompile(`[^a-zA-Z0-9_-]+`)
)

func sanitizeStorageID(raw string) string {
	clean := safeIDPattern.ReplaceAllString(strings.TrimSpace(raw), "_")
	if clean == "" {
		return "default"
	}
	if len(clean) > 80 {
		return clean[:80]
	}
	return clean
}

func managedDataDir() (string, error) {
	base, err := os.UserConfigDir()
	if err != nil || strings.TrimSpace(base) == "" {
		home, herr := os.UserHomeDir()
		if herr != nil {
			return "", fmt.Errorf("定位应用托管目录失败：%w", herr)
		}
		base = filepath.Join(home, ".pally")
	}
	dir := filepath.Join(base, "dev.pally.app")
	if err := os.MkdirAll(filepath.Join(dir, "chapters"), 0o755); err != nil {
		return "", err
	}
	return dir, nil
}

func openManagedDB() (*sql.DB, string, error) {
	storageMu.Lock()
	defer storageMu.Unlock()
	if storageDB != nil {
		return storageDB, storageDir, nil
	}
	dir, err := managedDataDir()
	if err != nil {
		return nil, "", err
	}
	dbPath := filepath.Join(dir, "pally.sqlite")
	dsn := "file:" + (&url.URL{Path: filepath.ToSlash(dbPath)}).EscapedPath() + "?_pragma=journal_mode(WAL)&_pragma=busy_timeout(5000)"
	db, err := sql.Open("sqlite3", dsn)
	if err != nil {
		return nil, "", err
	}
	db.SetMaxOpenConns(1)
	schema := `
CREATE TABLE IF NOT EXISTS kv_store (
	key TEXT PRIMARY KEY,
	value TEXT NOT NULL,
	updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS review_logs (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	card_id TEXT NOT NULL,
	rating INTEGER NOT NULL,
	state INTEGER NOT NULL,
	stability REAL NOT NULL,
	difficulty REAL NOT NULL,
	reviewed_at INTEGER NOT NULL
);`
	if _, err := db.Exec(schema); err != nil {
		_ = db.Close()
		return nil, "", err
	}
	storageDB = db
	storageDir = dir
	return storageDB, storageDir, nil
}

func loadWorkspaceState(ctx context.Context) (loadedWorkspaceState, error) {
	db, dir, err := openManagedDB()
	if err != nil {
		return loadedWorkspaceState{}, err
	}
	var raw string
	err = db.QueryRowContext(ctx, `SELECT value FROM kv_store WHERE key = 'workspace_v2'`).Scan(&raw)
	if err != nil && err != sql.ErrNoRows {
		return loadedWorkspaceState{}, err
	}
	chapters := map[string]string{}
	chapRoot := filepath.Join(dir, "chapters")
	_ = filepath.WalkDir(chapRoot, func(path string, d os.DirEntry, walkErr error) error {
		if walkErr != nil || d.IsDir() || !strings.HasSuffix(d.Name(), ".mdx") {
			return nil
		}
		data, rerr := os.ReadFile(path)
		if rerr != nil {
			return nil
		}
		chapID := strings.TrimSuffix(d.Name(), ".mdx")
		chapters[chapID] = string(data)
		return nil
	})
	return loadedWorkspaceState{StateJSON: raw, Chapters: chapters}, nil
}

func saveWorkspaceState(ctx context.Context, stateJSON string, chapters []chapterMDXFile) (bool, error) {
	db, dir, err := openManagedDB()
	if err != nil {
		return false, err
	}
	now := time.Now().UnixMilli()
	if _, err := db.ExecContext(ctx,
		`INSERT INTO kv_store(key, value, updated_at) VALUES('workspace_v2', ?, ?)
		 ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
		stateJSON, now,
	); err != nil {
		return false, err
	}
	for _, ch := range chapters {
		nbDir := filepath.Join(dir, "chapters", sanitizeStorageID(ch.NotebookID))
		if err := os.MkdirAll(nbDir, 0o755); err != nil {
			return false, err
		}
		filePath := filepath.Join(nbDir, sanitizeStorageID(ch.ChapterID)+".mdx")
		if err := os.WriteFile(filePath, []byte(ch.Content), 0o644); err != nil {
			return false, err
		}
	}
	return true, nil
}

func appendReviewLog(ctx context.Context, entry reviewLogDTO) (bool, error) {
	db, _, err := openManagedDB()
	if err != nil {
		return false, err
	}
	ts := entry.ReviewedAt
	if ts <= 0 {
		ts = time.Now().UnixMilli()
	}
	_, err = db.ExecContext(ctx,
		`INSERT INTO review_logs(card_id, rating, state, stability, difficulty, reviewed_at) VALUES(?, ?, ?, ?, ?, ?)`,
		entry.CardID, entry.Rating, entry.State, entry.Stability, entry.Difficulty, ts,
	)
	if err != nil {
		return false, err
	}
	return true, nil
}

func init() {
	tsx.RegisterFunctions("pally/storage", map[string]any{
		"loadState":       loadWorkspaceState,
		"saveState":       saveWorkspaceState,
		"appendReviewLog": appendReviewLog,
	})
}
