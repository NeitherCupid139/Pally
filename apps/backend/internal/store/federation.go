// Federation write-side storage: peers, rules, outbox and receipts. The read
// surface already lives in store.go; these methods complete the port.
package store

import (
	"encoding/json"
	"fmt"

	"pally/backend/internal/federation"
)

// FedPeerUpsert registers or refreshes a peer's signing and encryption keys.
func (s *Store) FedPeerUpsert(deviceID, publicKey, encKey string, now int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(`INSERT INTO federation_peers
		(device_id,public_key_b64,added_at,revoked_at,enc_key_b64)
		VALUES (?,?,?,NULL,?)
		ON CONFLICT(device_id) DO UPDATE SET
		  public_key_b64=excluded.public_key_b64,
		  enc_key_b64=excluded.enc_key_b64,
		  revoked_at=NULL`, deviceID, publicKey, now, encKey)
	if err != nil {
		return fmt.Errorf("upsert peer: %w", err)
	}
	return nil
}

// FedRuleAdd creates a standing sharing rule with a bounded field whitelist.
func (s *Store) FedRuleAdd(id, peer string, fields []string, mode string, createdAt, expiresAt int64) (FedRule, error) {
	if id == "" {
		id = newID()
	}
	if mode != "once" && mode != "always" {
		mode = "once"
	}
	fieldsJSON, err := json.Marshal(fields)
	if err != nil {
		return FedRule{}, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err = s.db.Exec(`INSERT OR REPLACE INTO federation_rules
		(id,peer,fields,mode,created_at,expires_at,revoked_at)
		VALUES (?,?,?,?,?,?,NULL)`, id, peer, string(fieldsJSON), mode, createdAt, expiresAt)
	if err != nil {
		return FedRule{}, fmt.Errorf("add rule: %w", err)
	}
	return FedRule{ID: id, Peer: peer, Fields: fields, Mode: mode, ExpiresAt: expiresAt}, nil
}

// FedOutboxInsert records an envelope before delivery.
func (s *Store) FedOutboxInsert(env federation.Envelope, now int64) error {
	encoded, err := json.Marshal(env)
	if err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err = s.db.Exec(`INSERT OR REPLACE INTO federation_outbox
		(message_id,recipient,envelope,created_at,sent_at) VALUES (?,?,?,?,NULL)`,
		env.MessageID, env.Recipient, string(encoded), now)
	if err != nil {
		return fmt.Errorf("insert outbox: %w", err)
	}
	return nil
}

// FedOutboxMarkSent records a successful delivery.
func (s *Store) FedOutboxMarkSent(messageID string, now int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(`UPDATE federation_outbox SET sent_at = ? WHERE message_id = ?`, now, messageID)
	if err != nil {
		return fmt.Errorf("mark outbox sent: %w", err)
	}
	return nil
}

// FedReceiptInsert stores one delivery receipt.
func (s *Store) FedReceiptInsert(messageID, recipient string, now int64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, err := s.db.Exec(`INSERT OR IGNORE INTO federation_receipts
		(message_id,recipient,received_at) VALUES (?,?,?)`, messageID, recipient, now)
	if err != nil {
		return fmt.Errorf("insert receipt: %w", err)
	}
	return nil
}
