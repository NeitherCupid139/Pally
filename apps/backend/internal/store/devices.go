// Device registry storage. Only secret hashes and public keys are persisted.
package store

import (
	"database/sql"
	"errors"
	"fmt"

	"pally/backend/internal/device"
)

// DeviceInsert stores a registered device.
func (s *Store) DeviceInsert(record device.Record) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(`INSERT OR REPLACE INTO devices
		(id,name,secret_hash,created_at,revoked_at,last_seen,device_pubkey)
		VALUES (?,?,?,?,?,?,?)`,
		record.ID, record.Name, record.SecretHash, record.CreatedAt,
		nullInt64(record.RevokedAt), nullInt64(record.LastSeen), nullString(record.Pubkey))
	if err != nil {
		return fmt.Errorf("insert device: %w", err)
	}
	return nil
}

// DeviceGet reads one device. A missing id returns a zero record.
func (s *Store) DeviceGet(id string) (device.Record, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var r device.Record
	var revoked, seen sql.NullInt64
	var pubkey sql.NullString
	err := s.db.QueryRow(`SELECT id,name,secret_hash,created_at,revoked_at,last_seen,device_pubkey
		FROM devices WHERE id = ?`, id).
		Scan(&r.ID, &r.Name, &r.SecretHash, &r.CreatedAt, &revoked, &seen, &pubkey)
	if errors.Is(err, sql.ErrNoRows) {
		return device.Record{}, nil
	}
	if err != nil {
		return device.Record{}, fmt.Errorf("get device: %w", err)
	}
	r.RevokedAt, r.LastSeen, r.Pubkey = revoked.Int64, seen.Int64, pubkey.String
	return r, nil
}

// DeviceList returns every device, newest first.
func (s *Store) DeviceList() ([]device.Record, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	rows, err := s.db.Query(`SELECT id,name,secret_hash,created_at,revoked_at,last_seen,device_pubkey
		FROM devices ORDER BY created_at DESC`)
	if err != nil {
		return nil, fmt.Errorf("list devices: %w", err)
	}
	defer rows.Close()
	var out []device.Record
	for rows.Next() {
		var r device.Record
		var revoked, seen sql.NullInt64
		var pubkey sql.NullString
		if err := rows.Scan(&r.ID, &r.Name, &r.SecretHash, &r.CreatedAt, &revoked, &seen, &pubkey); err != nil {
			return nil, err
		}
		r.RevokedAt, r.LastSeen, r.Pubkey = revoked.Int64, seen.Int64, pubkey.String
		out = append(out, r)
	}
	if out == nil {
		out = []device.Record{}
	}
	return out, rows.Err()
}

// DeviceRevoke marks a device revoked. Revocation is immediate and permanent.
func (s *Store) DeviceRevoke(id string, now int64) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec(`UPDATE devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL`, now, id)
	if err != nil {
		return false, fmt.Errorf("revoke device: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}

// DeviceHeartbeat refreshes last_seen and optionally the device public key.
func (s *Store) DeviceHeartbeat(id string, now int64, pubkey string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var err error
	if pubkey == "" {
		_, err = s.db.Exec(`UPDATE devices SET last_seen = ? WHERE id = ? AND revoked_at IS NULL`, now, id)
	} else {
		_, err = s.db.Exec(`UPDATE devices SET last_seen = ?, device_pubkey = ? WHERE id = ? AND revoked_at IS NULL`, now, pubkey, id)
	}
	if err != nil {
		return false, fmt.Errorf("device heartbeat: %w", err)
	}
	return s.deviceExists(id)
}

func (s *Store) deviceExists(id string) (bool, error) {
	var n int64
	err := s.db.QueryRow(`SELECT COUNT(*) FROM devices WHERE id = ? AND revoked_at IS NULL`, id).Scan(&n)
	return n > 0, err
}

// DevicePubkey stores the public key used to verify federation envelopes.
func (s *Store) DevicePubkey(id, pubkey string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res, err := s.db.Exec(`UPDATE devices SET device_pubkey = ? WHERE id = ? AND revoked_at IS NULL`, pubkey, id)
	if err != nil {
		return false, fmt.Errorf("set device pubkey: %w", err)
	}
	n, _ := res.RowsAffected()
	return n > 0, nil
}
