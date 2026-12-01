// Storage for on-demand health, spend and location data. These tables are
// deliberately separate from task events: they are user facts, not audit rows.
package store

import (
	"database/sql"
	"errors"
	"fmt"
	"math"
)

// HealthSample is one metric sample.
type HealthSample struct {
	Metric     string  `json:"metric"`
	RecordedAt int64   `json:"recorded_at"`
	Value      float64 `json:"value"`
	Unit       string  `json:"unit,omitempty"`
	Source     string  `json:"source,omitempty"`
}

func validMetric(metric string) bool {
	switch metric {
	case "hrv_sdnn", "resting_hr", "sleep_minutes", "heart_rate":
		return true
	}
	return false
}

func validValue(metric string, value float64) bool {
	if math.IsNaN(value) || math.IsInf(value, 0) {
		return false
	}
	switch metric {
	case "hrv_sdnn":
		return value >= 1 && value <= 500
	case "resting_hr", "heart_rate":
		return value >= 20 && value <= 250
	case "sleep_minutes":
		return value >= 1 && value <= 1440
	}
	return false
}

// HealthSampleInsert writes one sample; a duplicate metric+timestamp is a
// no-op so a host may retry a push safely.
func (s *Store) HealthSampleInsert(sample HealthSample, now int64) error {
	if !validMetric(sample.Metric) || !validValue(sample.Metric, sample.Value) {
		return fmt.Errorf("健康指标或数值非法")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(`INSERT OR IGNORE INTO health_samples
		(metric,recorded_at,value,unit,source,created_at) VALUES (?,?,?,?,?,?)`,
		sample.Metric, sample.RecordedAt, sample.Value, sample.Unit, sample.Source, now)
	if err != nil {
		return fmt.Errorf("insert health sample: %w", err)
	}
	return nil
}

// HealthSamples lists samples of one metric in ascending time order.
func (s *Store) HealthSamples(metric string, limit int) ([]HealthSample, error) {
	if !validMetric(metric) {
		return nil, fmt.Errorf("未知健康指标：%s", metric)
	}
	if limit <= 0 || limit > 1000 {
		limit = 200
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	rows, err := s.db.Query(`SELECT metric,recorded_at,value,unit,source
		FROM health_samples WHERE metric = ? ORDER BY recorded_at ASC LIMIT ?`, metric, limit)
	if err != nil {
		return nil, fmt.Errorf("list health samples: %w", err)
	}
	defer rows.Close()
	var out []HealthSample
	for rows.Next() {
		var sample HealthSample
		if err := rows.Scan(&sample.Metric, &sample.RecordedAt, &sample.Value, &sample.Unit, &sample.Source); err != nil {
			return nil, err
		}
		out = append(out, sample)
	}
	if out == nil {
		out = []HealthSample{}
	}
	return out, rows.Err()
}

// SpendRecord is one user-provided expense entry.
type SpendRecord struct {
	ID        string  `json:"id"`
	Amount    float64 `json:"amount"`
	Currency  string  `json:"currency"`
	Category  string  `json:"category"`
	Note      string  `json:"note,omitempty"`
	SpentAt   int64   `json:"spent_at"`
	CreatedAt int64   `json:"created_at"`
}

// SpendInsert stores one expense. Amount is bounded to the same (0, 1e6]
// window as the Rust tool.
func (s *Store) SpendInsert(record SpendRecord, now int64) (SpendRecord, error) {
	if record.Amount <= 0 || record.Amount > 1_000_000 || math.IsNaN(record.Amount) {
		return SpendRecord{}, fmt.Errorf("金额必须落在 (0, 1000000]")
	}
	if record.Currency == "" {
		record.Currency = "CNY"
	}
	if record.Category == "" {
		record.Category = "其他"
	}
	if record.ID == "" {
		record.ID = newID()
	}
	record.CreatedAt = now
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(`INSERT INTO spend_records
		(id,amount,currency,category,note,spent_at,created_at) VALUES (?,?,?,?,?,?,?)`,
		record.ID, record.Amount, record.Currency, record.Category, record.Note, record.SpentAt, now)
	if err != nil {
		return SpendRecord{}, fmt.Errorf("insert spend: %w", err)
	}
	return record, nil
}

// SpendList lists expenses newest first.
func (s *Store) SpendList(limit int) ([]SpendRecord, error) {
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	rows, err := s.db.Query(`SELECT id,amount,currency,category,note,spent_at,created_at
		FROM spend_records ORDER BY spent_at DESC LIMIT ?`, limit)
	if err != nil {
		return nil, fmt.Errorf("list spend: %w", err)
	}
	defer rows.Close()
	var out []SpendRecord
	for rows.Next() {
		var r SpendRecord
		if err := rows.Scan(&r.ID, &r.Amount, &r.Currency, &r.Category, &r.Note, &r.SpentAt, &r.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	if out == nil {
		out = []SpendRecord{}
	}
	return out, rows.Err()
}

// LocationRequest is one pending or resolved on-demand location request.
type LocationRequest struct {
	ID         string   `json:"id"`
	Status     string   `json:"status"`
	Lat        *float64 `json:"lat,omitempty"`
	Lng        *float64 `json:"lng,omitempty"`
	Accuracy   *float64 `json:"accuracy,omitempty"`
	CreatedAt  int64    `json:"created_at"`
	ResolvedAt int64    `json:"resolved_at,omitempty"`
}

// LocationRequestNew creates a pending request.
func (s *Store) LocationRequestNew(now int64) (LocationRequest, error) {
	req := LocationRequest{ID: newID(), Status: "pending", CreatedAt: now}
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(`INSERT INTO location_requests (id,status,created_at) VALUES (?,?,?)`,
		req.ID, req.Status, now)
	if err != nil {
		return LocationRequest{}, fmt.Errorf("create location request: %w", err)
	}
	return req, nil
}

// LocationPending returns the oldest unresolved request.
func (s *Store) LocationPending() (LocationRequest, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var req LocationRequest
	err := s.db.QueryRow(`SELECT id,status,created_at FROM location_requests
		WHERE status = 'pending' ORDER BY created_at ASC LIMIT 1`).
		Scan(&req.ID, &req.Status, &req.CreatedAt)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return LocationRequest{}, nil
		}
		return LocationRequest{}, fmt.Errorf("pending location: %w", err)
	}
	return req, nil
}

// LocationResolve accepts or rejects a pending request.
func (s *Store) LocationResolve(id, status string, lat, lng, accuracy *float64, now int64) (bool, error) {
	if status != "accepted" && status != "denied" {
		return false, fmt.Errorf("未知定位结果：%s", status)
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	var err error
	if status == "accepted" {
		_, err = s.db.Exec(`UPDATE location_requests
			SET status='accepted',lat=?,lng=?,accuracy=?,resolved_at=?
			WHERE id=? AND status='pending'`, lat, lng, accuracy, now, id)
	} else {
		_, err = s.db.Exec(`UPDATE location_requests SET status='denied',resolved_at=?
			WHERE id=? AND status='pending'`, now, id)
	}
	if err != nil {
		return false, fmt.Errorf("resolve location: %w", err)
	}
	return true, nil
}
