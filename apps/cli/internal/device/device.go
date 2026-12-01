// Package device is the local control plane: device records, short-lived
// tickets and the instance signing key. Only hashes of device secrets are
// persisted; a plaintext secret appears exactly once in register responses.
package device

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	ticketPrefix = "tk1."
	hmacDomain   = "pally-ticket-v1|"
)

// Record is one registered device.
type Record struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	SecretHash string `json:"secret_hash,omitempty"`
	CreatedAt  int64  `json:"created_at"`
	RevokedAt  int64  `json:"revoked_at,omitempty"`
	LastSeen   int64  `json:"last_seen,omitempty"`
	Pubkey     string `json:"device_pubkey,omitempty"`
}

// Register creates a device and returns its one-time plaintext secret.
func Register(name string, now int64) (Record, string) {
	buf := make([]byte, 16)
	_, _ = rand.Read(buf)
	secret := hex.EncodeToString(buf) + hex.EncodeToString(randomHex(16))
	return Record{
		ID:         "dev_" + hex.EncodeToString(randomHex(16)),
		Name:       strings.TrimSpace(name),
		SecretHash: HashSecret(secret),
		CreatedAt:  now,
		LastSeen:   now,
	}, secret
}

// RecordWithCredentials builds a local record from a server-issued device id
// and secret. The plaintext secret is used for the hash and then discarded.
func RecordWithCredentials(id, name, secret string, now int64) (Record, error) {
	if !ValidID(id) {
		return Record{}, fmt.Errorf("设备 ID 或名称格式不合法")
	}
	name = strings.TrimSpace(name)
	if name == "" || len([]rune(name)) > 80 {
		return Record{}, fmt.Errorf("设备 ID 或名称格式不合法")
	}
	if len(secret) != 64 || !isHex(secret) {
		return Record{}, fmt.Errorf("设备凭据格式不合法")
	}
	return Record{
		ID: id, Name: name, SecretHash: HashSecret(secret),
		CreatedAt: now, LastSeen: now,
	}, nil
}

func ValidID(id string) bool {
	if !strings.HasPrefix(id, "dev_") || len(id) != 36 {
		return false
	}
	return isHex(id[4:])
}

func isHex(s string) bool {
	for _, r := range s {
		if !((r >= '0' && r <= '9') || (r >= 'a' && r <= 'f') || (r >= 'A' && r <= 'F')) {
			return false
		}
	}
	return true
}

func randomHex(n int) []byte {
	buf := make([]byte, n)
	_, _ = rand.Read(buf)
	return buf
}

// HashSecret is the only persisted representation of a device secret.
func HashSecret(secret string) string {
	sum := sha256.Sum256([]byte(secret))
	return hex.EncodeToString(sum[:])
}

// VerifySecret checks a presented secret against the stored hash.
func VerifySecret(record Record, secret string) bool {
	return record.SecretHash != "" && record.SecretHash == HashSecret(secret)
}

// LoadOrCreateInstanceKey reads (or creates) data_dir/ipc.key with 0600.
func LoadOrCreateInstanceKey(dataDir string) ([]byte, error) {
	path := filepath.Join(dataDir, "ipc.key")
	raw, err := os.ReadFile(path)
	if err == nil {
		key, err := hex.DecodeString(strings.TrimSpace(string(raw)))
		if err != nil || len(key) != 32 {
			return nil, fmt.Errorf("ipc.key 不是合法的 32 字节 hex")
		}
		return key, nil
	}
	if !os.IsNotExist(err) {
		return nil, err
	}
	key := randomHex(32)
	if err := os.WriteFile(path, []byte(hex.EncodeToString(key)), 0o600); err != nil {
		return nil, err
	}
	return key, nil
}

// IssueTicket signs a short-lived relay ticket.
func IssueTicket(key []byte, deviceID string, ttlSecs, nowMS int64) (string, int64, error) {
	exp := nowMS/1000 + ttlSecs
	payload := map[string]any{
		"d": deviceID,
		"e": exp,
		"n": hex.EncodeToString(randomHex(16)),
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return "", 0, err
	}
	encoded := base64.RawURLEncoding.EncodeToString(body)
	mac := hmac.New(sha256.New, key)
	_, _ = mac.Write([]byte(hmacDomain + encoded))
	return ticketPrefix + encoded + "." + hex.EncodeToString(mac.Sum(nil)), exp * 1000, nil
}

// VerifyTicket checks format, HMAC and expiry. Revocation is checked by the
// caller against the device table.
func VerifyTicket(key []byte, ticket string, nowMS int64) (string, error) {
	if !strings.HasPrefix(ticket, ticketPrefix) {
		return "", fmt.Errorf("票据格式非法")
	}
	rest := strings.TrimPrefix(ticket, ticketPrefix)
	body, sig, ok := strings.Cut(rest, ".")
	if !ok {
		return "", fmt.Errorf("票据格式非法")
	}
	mac := hmac.New(sha256.New, key)
	_, _ = mac.Write([]byte(hmacDomain + body))
	if !hmac.Equal([]byte(hex.EncodeToString(mac.Sum(nil))), []byte(sig)) {
		return "", fmt.Errorf("票据签名不符")
	}
	raw, err := base64.RawURLEncoding.DecodeString(body)
	if err != nil {
		return "", fmt.Errorf("票据载荷非法")
	}
	var payload struct {
		D string `json:"d"`
		E int64  `json:"e"`
	}
	if err := json.Unmarshal(raw, &payload); err != nil || payload.D == "" || payload.E == 0 {
		return "", fmt.Errorf("票据载荷不是合法 JSON")
	}
	if nowMS/1000 >= payload.E {
		return "", fmt.Errorf("票据已过期")
	}
	return payload.D, nil
}

// Pairing is a one-time invitation handoff for a mobile device.
type Pairing struct {
	Code      string `json:"code"`
	ExpiresAt int64  `json:"expires_at"`
}

// NewPairing creates a short-lived pairing code.
func NewPairing(ttlSecs int, now int64) Pairing {
	return Pairing{Code: hex.EncodeToString(randomHex(16)), ExpiresAt: now + int64(ttlSecs)*1000}
}

// NowMS is a single clock for the package.
func NowMS() int64 { return time.Now().UnixMilli() }
