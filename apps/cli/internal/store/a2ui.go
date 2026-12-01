// A2UI stream state. A stream is opened against one chat message and carries
// ordered frames that the host replays to the renderer.
package store

import (
	"database/sql"
	"errors"
	"fmt"
)

// A2UIStream is one chat-attached stream.
type A2UIStream struct {
	StreamID        string `json:"stream_id"`
	BotID           string `json:"bot_id"`
	SessionID       string `json:"session_id"`
	SourceMessageID int64  `json:"source_message_id"`
	Status          string `json:"status"`
	LastSeq         int64  `json:"last_seq"`
	ErrorCode       string `json:"error_code,omitempty"`
	CreatedAt       int64  `json:"created_at"`
	UpdatedAt       int64  `json:"updated_at"`
}

// A2UIFrame is one persisted stream frame.
type A2UIFrame struct {
	Seq       int64  `json:"seq"`
	FrameJSON string `json:"frame_json"`
	CreatedAt int64  `json:"created_at"`
}

// A2UIStreamOpen creates a session and stream, and records the request id for
// idempotent retries. A repeated request id with the same hash returns the
// existing stream; a different hash is a conflict.
func (s *Store) A2UIStreamOpen(botID, requestID, requestHash, streamID string, sourceMessageID, now int64) (A2UIStream, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	tx, err := s.db.Begin()
	if err != nil {
		return A2UIStream{}, err
	}
	defer tx.Rollback()
	var oldHash, oldStream sql.NullString
	if err := tx.QueryRow(`SELECT request_hash,stream_id FROM a2ui_start_requests
		WHERE bot_id = ? AND request_id = ?`, botID, requestID).Scan(&oldHash, &oldStream); err == nil {
		if oldHash.String != requestHash {
			return A2UIStream{}, fmt.Errorf("request_id 已用于不同载荷")
		}
		if oldStream.String != "" {
			return s.txA2UIStream(tx, oldStream.String)
		}
		return A2UIStream{}, fmt.Errorf("同载荷的 stream 仍在启动中")
	} else if !errors.Is(err, sql.ErrNoRows) {
		return A2UIStream{}, err
	}
	sessionID := botID
	if _, err := tx.Exec(`INSERT OR IGNORE INTO a2ui_sessions (session_id,bot_id,created_at) VALUES (?,?,?)`,
		sessionID, botID, now); err != nil {
		return A2UIStream{}, err
	}
	stream := A2UIStream{
		StreamID: streamID, BotID: botID, SessionID: sessionID,
		SourceMessageID: sourceMessageID, Status: "open", CreatedAt: now, UpdatedAt: now,
	}
	if _, err := tx.Exec(`INSERT INTO a2ui_streams
		(stream_id,bot_id,session_id,source_message_id,status,last_seq,created_at,updated_at)
		VALUES (?,?,?,?,?,0,?,?)`,
		stream.StreamID, stream.BotID, stream.SessionID, stream.SourceMessageID,
		stream.Status, now, now); err != nil {
		return A2UIStream{}, err
	}
	if _, err := tx.Exec(`INSERT INTO a2ui_start_requests
		(bot_id,request_id,request_hash,stream_id,status,created_at,updated_at)
		VALUES (?,?,?,?,'processing',?,?)`, botID, requestID, requestHash, streamID, now, now); err != nil {
		return A2UIStream{}, err
	}
	if err := tx.Commit(); err != nil {
		return A2UIStream{}, err
	}
	return stream, nil
}

type rowQueryer interface {
	QueryRow(query string, args ...any) *sql.Row
}

func (s *Store) txA2UIStream(tx rowQueryer, streamID string) (A2UIStream, error) {
	var stream A2UIStream
	err := tx.QueryRow(`SELECT stream_id,bot_id,session_id,source_message_id,status,last_seq,
		COALESCE(error_code,''),created_at,updated_at FROM a2ui_streams WHERE stream_id = ?`, streamID).
		Scan(&stream.StreamID, &stream.BotID, &stream.SessionID, &stream.SourceMessageID,
			&stream.Status, &stream.LastSeq, &stream.ErrorCode, &stream.CreatedAt, &stream.UpdatedAt)
	if err != nil {
		return A2UIStream{}, err
	}
	return stream, nil
}

// A2UIStream reads one stream.
func (s *Store) A2UIStream(streamID string) (A2UIStream, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.txA2UIStream(s.db, streamID)
}

// A2UIAppendFrame appends the next frame and advances last_seq atomically.
func (s *Store) A2UIAppendFrame(streamID, frameJSON string, now int64) (A2UIFrame, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	tx, err := s.db.Begin()
	if err != nil {
		return A2UIFrame{}, err
	}
	defer tx.Rollback()
	stream, err := s.txA2UIStream(tx, streamID)
	if err != nil {
		return A2UIFrame{}, err
	}
	frame := A2UIFrame{Seq: stream.LastSeq + 1, FrameJSON: frameJSON, CreatedAt: now}
	if _, err := tx.Exec(`INSERT INTO a2ui_stream_frames (stream_id,seq,frame_json,created_at) VALUES (?,?,?,?)`,
		streamID, frame.Seq, frameJSON, now); err != nil {
		return A2UIFrame{}, err
	}
	if _, err := tx.Exec(`UPDATE a2ui_streams SET last_seq = ?, updated_at = ? WHERE stream_id = ?`,
		frame.Seq, now, streamID); err != nil {
		return A2UIFrame{}, err
	}
	if err := tx.Commit(); err != nil {
		return A2UIFrame{}, err
	}
	return frame, nil
}

// A2UIFramesAfter reads frames with seq > after.
func (s *Store) A2UIFramesAfter(streamID string, after int64, limit int) ([]A2UIFrame, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if limit <= 0 || limit > 500 {
		limit = 200
	}
	rows, err := s.db.Query(`SELECT seq,frame_json,created_at FROM a2ui_stream_frames
		WHERE stream_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?`, streamID, after, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []A2UIFrame
	for rows.Next() {
		var frame A2UIFrame
		if err := rows.Scan(&frame.Seq, &frame.FrameJSON, &frame.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, frame)
	}
	if out == nil {
		out = []A2UIFrame{}
	}
	return out, rows.Err()
}

// A2UIStreamFinish closes a stream and records the start receipt.
func (s *Store) A2UIStreamFinish(botID, requestID, streamID, status, errorCode, receiptJSON string, now int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`UPDATE a2ui_streams SET status = ?, error_code = ?, updated_at = ? WHERE stream_id = ?`,
		status, nullString(errorCode), now, streamID); err != nil {
		return err
	}
	if _, err := tx.Exec(`UPDATE a2ui_start_requests
		SET status = ?, receipt_json = ?, error_code = ?, updated_at = ?
		WHERE bot_id = ? AND request_id = ?`, status, nullString(receiptJSON), nullString(errorCode), now, botID, requestID); err != nil {
		return err
	}
	return tx.Commit()
}

// A2UISurfaceUpsert stores the latest surface snapshot for a session.
func (s *Store) A2UISurfaceUpsert(sessionID, surfaceID, streamID, catalogID, components, dataModel string, now int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(`INSERT OR REPLACE INTO a2ui_surfaces
		(session_id,surface_id,stream_id,catalog_id,components_json,data_model_json,updated_at)
		VALUES (?,?,?,?,?,?,?)`, sessionID, surfaceID, streamID, nullString(catalogID), components, dataModel, now)
	return err
}
