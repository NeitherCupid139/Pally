// [INPUT]: 依赖 open-spaced-repetition/go-fsrs/v3 与 nsgo-tsx/pkg/tsx 的函数注册能力
// [OUTPUT]: 向 TSX 注册 pally/fsrs 的 newCard、preview、review、retrievability 四个科学间隔重复调度函数
// [POS]: bridge 包的 FSRS 复习调度边界。直接复用开源 go-fsrs/v3 算法，计算卡片记忆稳定性、难度、可提取率及四档复习间隔预览，不手写艾宾浩斯硬编码。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package bridge

import (
	"fmt"
	"math"
	"time"

	"github.com/nsgo-dev/nsgo-tsx/pkg/tsx"
	fsrs "github.com/open-spaced-repetition/go-fsrs/v3"
)

type fsrsCardDTO struct {
	DueMs          int64   `json:"dueMs"`
	Stability      float64 `json:"stability"`
	Difficulty     float64 `json:"difficulty"`
	ElapsedDays    int64   `json:"elapsedDays"`
	ScheduledDays  int64   `json:"scheduledDays"`
	Reps           int64   `json:"reps"`
	Lapses         int64   `json:"lapses"`
	State          int     `json:"state"`
	LastReviewMs   int64   `json:"lastReviewMs"`
	Retrievability float64 `json:"retrievability"`
}

type fsrsPreviewOption struct {
	Rating        int         `json:"rating"`
	Label         string      `json:"label"`
	IntervalLabel string      `json:"intervalLabel"`
	Card          fsrsCardDTO `json:"card"`
}

var defaultFSRS = fsrs.NewFSRS(fsrs.DefaultParam())

func toFSRSCard(dto fsrsCardDTO) fsrs.Card {
	c := fsrs.Card{
		Stability:     dto.Stability,
		Difficulty:    dto.Difficulty,
		ElapsedDays:   uint64(max(0, dto.ElapsedDays)),
		ScheduledDays: uint64(max(0, dto.ScheduledDays)),
		Reps:          uint64(max(0, dto.Reps)),
		Lapses:        uint64(max(0, dto.Lapses)),
		State:         fsrs.State(dto.State),
	}
	if dto.DueMs > 0 {
		c.Due = time.UnixMilli(dto.DueMs)
	}
	if dto.LastReviewMs > 0 {
		c.LastReview = time.UnixMilli(dto.LastReviewMs)
	}
	return c
}

func fromFSRSCard(c fsrs.Card, now time.Time) fsrsCardDTO {
	var dueMs, lastMs int64
	if !c.Due.IsZero() {
		dueMs = c.Due.UnixMilli()
	}
	if !c.LastReview.IsZero() {
		lastMs = c.LastReview.UnixMilli()
	}
	ret := defaultFSRS.GetRetrievability(c, now)
	if math.IsNaN(ret) || math.IsInf(ret, 0) {
		ret = 1
	}
	return fsrsCardDTO{
		DueMs:          dueMs,
		Stability:      math.Round(c.Stability*100) / 100,
		Difficulty:     math.Round(c.Difficulty*100) / 100,
		ElapsedDays:    int64(c.ElapsedDays),
		ScheduledDays:  int64(c.ScheduledDays),
		Reps:           int64(c.Reps),
		Lapses:         int64(c.Lapses),
		State:          int(c.State),
		LastReviewMs:   lastMs,
		Retrievability: math.Round(ret*1000) / 1000,
	}
}

func formatInterval(due, now time.Time) string {
	diff := due.Sub(now)
	if diff <= time.Minute {
		return "1 分钟"
	}
	mins := int(math.Round(diff.Minutes()))
	if mins < 60 {
		return fmt.Sprintf("%d 分钟", mins)
	}
	hours := int(math.Round(diff.Hours()))
	if hours < 24 {
		return fmt.Sprintf("%d 小时", hours)
	}
	days := int(math.Round(diff.Hours() / 24))
	if days < 30 {
		return fmt.Sprintf("%d 天", days)
	}
	months := int(math.Round(float64(days) / 30))
	if months < 12 {
		return fmt.Sprintf("%d 个月", months)
	}
	years := float64(days) / 365
	return fmt.Sprintf("%.1f 年", years)
}

func fsrsNewCard(nowMs int64) fsrsCardDTO {
	now := time.Now()
	if nowMs > 0 {
		now = time.UnixMilli(nowMs)
	}
	c := fsrs.NewCard()
	c.Due = now
	return fromFSRSCard(c, now)
}

func fsrsPreview(card fsrsCardDTO, nowMs int64) []fsrsPreviewOption {
	now := time.Now()
	if nowMs > 0 {
		now = time.UnixMilli(nowMs)
	}
	rec := defaultFSRS.Repeat(toFSRSCard(card), now)
	specs := []struct {
		r     fsrs.Rating
		label string
	}{
		{fsrs.Again, "忘了"},
		{fsrs.Hard, "偏难"},
		{fsrs.Good, "记得"},
		{fsrs.Easy, "秒答"},
	}
	out := make([]fsrsPreviewOption, 0, len(specs))
	for _, sp := range specs {
		info := rec[sp.r]
		out = append(out, fsrsPreviewOption{
			Rating:        int(sp.r),
			Label:         sp.label,
			IntervalLabel: formatInterval(info.Card.Due, now),
			Card:          fromFSRSCard(info.Card, now),
		})
	}
	return out
}

func fsrsReview(card fsrsCardDTO, rating int, nowMs int64) fsrsCardDTO {
	now := time.Now()
	if nowMs > 0 {
		now = time.UnixMilli(nowMs)
	}
	r := fsrs.Rating(rating)
	if r < fsrs.Again || r > fsrs.Easy {
		r = fsrs.Good
	}
	info := defaultFSRS.Next(toFSRSCard(card), now, r)
	return fromFSRSCard(info.Card, now)
}

func fsrsRetrievability(card fsrsCardDTO, nowMs int64) float64 {
	now := time.Now()
	if nowMs > 0 {
		now = time.UnixMilli(nowMs)
	}
	ret := defaultFSRS.GetRetrievability(toFSRSCard(card), now)
	if math.IsNaN(ret) || math.IsInf(ret, 0) {
		return 1
	}
	return math.Round(ret*1000) / 1000
}

func init() {
	tsx.RegisterFunctions("pally/fsrs", map[string]any{
		"newCard":        fsrsNewCard,
		"preview":        fsrsPreview,
		"review":         fsrsReview,
		"retrievability": fsrsRetrievability,
	})
}
