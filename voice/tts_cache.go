// [INPUT]: 依赖标准库 os、path/filepath、sort、strings、sync、time
// [OUTPUT]: 导出 TTSCacheStats、TTSCacheDir、TouchTTSCacheEntry、PruneTTSCacheAsync、GetTTSCacheStats 与 ClearTTSCache
// [POS]: voice 包的 TTS WAV 磁盘缓存 LRU 管理器。按 mtime 追踪最近访问，超上限时异步淘汰最旧条目至 80% 水位，防止长期使用膨胀磁盘。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package voice

import (
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

// TTSCacheStats 描述 TTS 磁盘缓存占用情况。
type TTSCacheStats struct {
	Files      int   `json:"files"`
	Bytes      int64 `json:"bytes"`
	MaxBytes   int64 `json:"maxBytes"`
	Directory  string `json:"directory"`
}

var cachePruneMu sync.Mutex

// TTSCacheDir 返回并确保存在 Pally 的 TTS 缓存目录。
func TTSCacheDir() (string, error) {
	cacheDir, err := os.UserCacheDir()
	if err != nil {
		cacheDir = os.TempDir()
	}
	dir := filepath.Join(cacheDir, "Pally", "tts")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	return dir, nil
}

// TouchTTSCacheEntry 刷新缓存文件的 mtime，作为 LRU 最近使用时间戳。
func TouchTTSCacheEntry(path string) {
	now := time.Now()
	_ = os.Chtimes(path, now, now)
}

func maxBytesFromMB(mb int) int64 {
	if mb <= 0 {
		mb = DefaultTTSCacheMB
	}
	return int64(mb) * 1024 * 1024
}

type cacheEntry struct {
	path    string
	size    int64
	modTime time.Time
}

func listTTSEntries(dir string) ([]cacheEntry, int64) {
	items, err := os.ReadDir(dir)
	if err != nil {
		return nil, 0
	}
	entries := make([]cacheEntry, 0, len(items))
	var total int64
	for _, it := range items {
		if it.IsDir() || !strings.HasSuffix(it.Name(), ".wav") {
			continue
		}
		info, err := it.Info()
		if err != nil {
			continue
		}
		entries = append(entries, cacheEntry{
			path:    filepath.Join(dir, it.Name()),
			size:    info.Size(),
			modTime: info.ModTime(),
		})
		total += info.Size()
	}
	return entries, total
}

// PruneTTSCacheAsync 在后台按 LRU 淘汰最旧的 *.wav 文件，直到总占用不超过上限的 80%。
func PruneTTSCacheAsync(maxMB int) {
	go func() {
		if !cachePruneMu.TryLock() {
			return
		}
		defer cachePruneMu.Unlock()

		dir, err := TTSCacheDir()
		if err != nil {
			return
		}
		maxBytes := maxBytesFromMB(maxMB)
		entries, total := listTTSEntries(dir)
		if total <= maxBytes {
			return
		}
		target := (maxBytes * 8) / 10
		sort.Slice(entries, func(i, j int) bool {
			return entries[i].modTime.Before(entries[j].modTime)
		})
		for _, e := range entries {
			if total <= target {
				break
			}
			if os.Remove(e.path) == nil {
				total -= e.size
			}
		}
	}()
}

// GetTTSCacheStats 统计当前 TTS 磁盘缓存文件数与字节数。
func GetTTSCacheStats(maxMB int) TTSCacheStats {
	dir, err := TTSCacheDir()
	if err != nil {
		return TTSCacheStats{MaxBytes: maxBytesFromMB(maxMB)}
	}
	entries, total := listTTSEntries(dir)
	return TTSCacheStats{
		Files:     len(entries),
		Bytes:     total,
		MaxBytes:  maxBytesFromMB(maxMB),
		Directory: dir,
	}
}

// ClearTTSCache 删除所有已缓存的 TTS WAV 文件并返回更新后统计。
func ClearTTSCache(maxMB int) TTSCacheStats {
	cachePruneMu.Lock()
	defer cachePruneMu.Unlock()

	dir, err := TTSCacheDir()
	if err == nil {
		entries, _ := listTTSEntries(dir)
		for _, e := range entries {
			_ = os.Remove(e.path)
		}
	}
	return GetTTSCacheStats(maxMB)
}
