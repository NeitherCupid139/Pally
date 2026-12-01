// Package federation is the Bot-to-Bot sharing envelope: field whitelist,
// Ed25519 signature, X25519 + AES-256-GCM sealing, and the receive checks.
// Payloads are untrusted input on both ends: whitelist and size limits apply
// before and after decryption.
package federation

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os/exec"
	"sort"
	"strings"

	"golang.org/x/crypto/hkdf"
)

// SchemaVersion is the envelope protocol version.
const SchemaVersion uint32 = 1

// FieldWhitelist is the only set of field names a share may carry.
var FieldWhitelist = []string{
	"title", "start", "end", "location", "notes", "attendees", "ticket_code", "url",
}

const (
	fieldMaxBytes  = 4096
	fieldsMaxBytes = 16 * 1024
	maxTTLSecs     = 24 * 3600
)

// SealedFields is the encrypted payload: an ephemeral X25519 key, a nonce and
// the AES-256-GCM ciphertext.
type SealedFields struct {
	EPK   string `json:"epk"`
	Nonce string `json:"nonce"`
	CT    string `json:"ct"`
}

// Envelope is one sharing envelope.
type Envelope struct {
	MessageID     string         `json:"message_id"`
	Sender        string         `json:"sender"`
	Recipient     string         `json:"recipient"`
	CreatedAt     int64          `json:"created_at"`
	ExpiresAt     int64          `json:"expires_at"`
	SchemaVersion uint32         `json:"schema_version"`
	Fields        map[string]any `json:"fields"`
	Enc           *SealedFields  `json:"enc,omitempty"`
	Sig           string         `json:"sig"`
}

// Identity is the local device's signing and encryption keys.
type Identity struct {
	DeviceID   string   `json:"device_id"`
	KeyID      string   `json:"key_id"`
	Secret     string   `json:"secret"`     // Ed25519 seed, base64
	EncSecret  string   `json:"enc_secret"` // X25519 private, base64
	CreatedAt  int64    `json:"created_at"`
	RetiredIDs []string `json:"retired_key_ids,omitempty"`
}

// Generate creates a fresh identity.
func Generate(deviceID string, now int64) (Identity, error) {
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return Identity{}, err
	}
	encPriv, err := ecdh.X25519().GenerateKey(rand.Reader)
	if err != nil {
		return Identity{}, err
	}
	digest := sha256.Sum256(pub)
	return Identity{
		DeviceID:  deviceID,
		KeyID:     hex.EncodeToString(digest[:8]),
		Secret:    base64.StdEncoding.EncodeToString(priv.Seed()),
		EncSecret: base64.StdEncoding.EncodeToString(encPriv.Bytes()),
		CreatedAt: now,
	}, nil
}

func (id Identity) signingKey() (ed25519.PrivateKey, error) {
	seed, err := base64.StdEncoding.DecodeString(id.Secret)
	if err != nil || len(seed) != ed25519.SeedSize {
		return nil, fmt.Errorf("身份私钥不合法")
	}
	return ed25519.NewKeyFromSeed(seed), nil
}

func (id Identity) encPrivate() (*ecdh.PrivateKey, error) {
	raw, err := base64.StdEncoding.DecodeString(id.EncSecret)
	if err != nil || len(raw) != 32 {
		return nil, fmt.Errorf("加密私钥不合法")
	}
	return ecdh.X25519().NewPrivateKey(raw)
}

// PublicKey is the identity's Ed25519 public key (base64).
func (id Identity) PublicKey() (string, error) {
	key, err := id.signingKey()
	if err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(key.Public().(ed25519.PublicKey)), nil
}

// EncPublicKey is the identity's X25519 public key (base64).
func (id Identity) EncPublicKey() (string, error) {
	priv, err := id.encPrivate()
	if err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(priv.PublicKey().Bytes()), nil
}

// Sign signs data with the identity key.
func (id Identity) Sign(data []byte) (string, error) {
	key, err := id.signingKey()
	if err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(ed25519.Sign(key, data)), nil
}

// VerifySignature checks an Ed25519 signature.
func VerifySignature(publicB64 string, data []byte, sigB64 string) error {
	pub, err := base64.StdEncoding.DecodeString(publicB64)
	if err != nil || len(pub) != ed25519.PublicKeySize {
		return fmt.Errorf("公钥不合法")
	}
	sig, err := base64.StdEncoding.DecodeString(sigB64)
	if err != nil || len(sig) != ed25519.SignatureSize {
		return fmt.Errorf("签名必须是 64 字节")
	}
	if !ed25519.Verify(ed25519.PublicKey(pub), data, sig) {
		return fmt.Errorf("签名不符")
	}
	return nil
}

// canonical renders JSON with recursively sorted keys (signature and AAD input).
func canonical(v any) string {
	out, err := json.Marshal(sortValue(v))
	if err != nil {
		return "null"
	}
	return string(out)
}

func sortValue(v any) any {
	switch value := v.(type) {
	case map[string]any:
		keys := make([]string, 0, len(value))
		for k := range value {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		sorted := make(map[string]any, len(value))
		for _, k := range keys {
			sorted[k] = sortValue(value[k])
		}
		return sorted
	case []any:
		out := make([]any, len(value))
		for i, item := range value {
			out[i] = sortValue(item)
		}
		return out
	default:
		return v
	}
}

func headerOf(env Envelope) map[string]any {
	return map[string]any{
		"message_id": env.MessageID, "sender": env.Sender, "recipient": env.Recipient,
		"created_at": env.CreatedAt, "expires_at": env.ExpiresAt,
		"schema_version": env.SchemaVersion,
	}
}

// SigningBytes is what the signature covers: header + payload (ciphertext
// included, so tampering with either fails verification).
func (e Envelope) SigningBytes() []byte {
	unsigned := headerOf(e)
	if e.Enc != nil {
		unsigned["enc"] = map[string]any{"epk": e.Enc.EPK, "nonce": e.Enc.Nonce, "ct": e.Enc.CT}
	} else {
		unsigned["fields"] = e.Fields
	}
	return []byte(canonical(unsigned))
}

// AAD is the AEAD additional data: the envelope header.
func (e Envelope) AAD() []byte { return []byte(canonical(headerOf(e))) }

// ValidateFields checks the whitelist, sizes and value shapes.
func ValidateFields(fields map[string]any) error {
	total, _ := json.Marshal(fields)
	if len(total) > fieldsMaxBytes {
		return fmt.Errorf("字段区超限：%d > %d 字节", len(total), fieldsMaxBytes)
	}
	for k, v := range fields {
		if !contains(FieldWhitelist, k) {
			return fmt.Errorf("字段不在白名单：%s", k)
		}
		switch value := v.(type) {
		case string:
			if len(value) > fieldMaxBytes {
				return fmt.Errorf("字段 %s 超限", k)
			}
		case []any:
			if len(value) > 64 {
				return fmt.Errorf("字段 %s 元素过多", k)
			}
			for _, item := range value {
				s, ok := item.(string)
				if !ok {
					return fmt.Errorf("字段 %s 只接受字符串数组", k)
				}
				if len(s) > fieldMaxBytes {
					return fmt.Errorf("字段 %s 元素超限", k)
				}
			}
		case float64, bool:
		case nil:
			return fmt.Errorf("字段 %s 不接受 null", k)
		default:
			return fmt.Errorf("字段 %s 只接受标量/字符串数组（禁止嵌套结构）", k)
		}
	}
	return nil
}

func contains(list []string, v string) bool {
	for _, item := range list {
		if item == v {
			return true
		}
	}
	return false
}

// Seal encrypts fields to the recipient's X25519 public key.
func Seal(recipientEncPubB64 string, aad, fields []byte) (SealedFields, error) {
	recipient, err := ecdh.X25519().NewPublicKey(mustBase64(recipientEncPubB64))
	if err != nil {
		return SealedFields{}, fmt.Errorf("收件方加密公钥不合法")
	}
	ephemeral, err := ecdh.X25519().GenerateKey(rand.Reader)
	if err != nil {
		return SealedFields{}, err
	}
	shared, err := ephemeral.ECDH(recipient)
	if err != nil {
		return SealedFields{}, fmt.Errorf("密钥协商失败：%w", err)
	}
	key, err := deriveKey(shared)
	if err != nil {
		return SealedFields{}, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return SealedFields{}, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return SealedFields{}, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return SealedFields{}, err
	}
	ct := gcm.Seal(nil, nonce, fields, aad)
	return SealedFields{
		EPK:   base64.StdEncoding.EncodeToString(ephemeral.PublicKey().Bytes()),
		Nonce: base64.StdEncoding.EncodeToString(nonce),
		CT:    base64.StdEncoding.EncodeToString(ct),
	}, nil
}

// Open decrypts a sealed payload with the identity's X25519 private key.
func Open(identity Identity, senderEncPubB64 string, aad []byte, sealed SealedFields) ([]byte, error) {
	priv, err := identity.encPrivate()
	if err != nil {
		return nil, err
	}
	epk, err := ecdh.X25519().NewPublicKey(mustBase64(sealed.EPK))
	if err != nil {
		return nil, fmt.Errorf("临时公钥不合法")
	}
	// The sender's declared key is checked for shape; registration is the
	// caller's job.
	if _, err := ecdh.X25519().NewPublicKey(mustBase64(senderEncPubB64)); err != nil {
		return nil, fmt.Errorf("发件方加密公钥不合法")
	}
	shared, err := priv.ECDH(epk)
	if err != nil {
		return nil, fmt.Errorf("密钥协商失败：%w", err)
	}
	key, err := deriveKey(shared)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := mustBase64(sealed.Nonce)
	if len(nonce) != gcm.NonceSize() {
		return nil, fmt.Errorf("nonce 必须是 12 字节")
	}
	plaintext, err := gcm.Open(nil, nonce, mustBase64(sealed.CT), aad)
	if err != nil {
		return nil, fmt.Errorf("信封解密失败（密钥不匹配或头部被改）")
	}
	return plaintext, nil
}

func deriveKey(shared []byte) ([]byte, error) {
	reader := hkdf.New(sha256.New, shared, nil, []byte("pally-fed-v1"))
	key := make([]byte, 32)
	if _, err := reader.Read(key); err != nil {
		return nil, fmt.Errorf("HKDF 派生失败：%w", err)
	}
	return key, nil
}

func mustBase64(s string) []byte {
	raw, _ := base64.StdEncoding.DecodeString(s)
	return raw
}

// NewEnvelope builds and signs an envelope (plain or encrypted).
func NewEnvelope(identity Identity, recipient, recipientEncPubB64 string, fields map[string]any, nowMS, ttlSecs int64) (Envelope, error) {
	if err := ValidateFields(fields); err != nil {
		return Envelope{}, err
	}
	if ttlSecs < 1 {
		ttlSecs = 1
	}
	if ttlSecs > maxTTLSecs {
		ttlSecs = maxTTLSecs
	}
	env := Envelope{
		MessageID: newID(), Sender: identity.DeviceID, Recipient: recipient,
		CreatedAt: nowMS, ExpiresAt: nowMS/1000*1000 + ttlSecs*1000,
		SchemaVersion: SchemaVersion, Fields: fields,
	}
	if recipientEncPubB64 != "" {
		plaintext, _ := json.Marshal(fields)
		sealed, err := Seal(recipientEncPubB64, env.AAD(), plaintext)
		if err != nil {
			return Envelope{}, err
		}
		env.Fields = map[string]any{}
		env.Enc = &sealed
	}
	sig, err := identity.Sign(env.SigningBytes())
	if err != nil {
		return Envelope{}, err
	}
	env.Sig = sig
	return env, nil
}

// Verify checks version, recipient, TTL, fields and signature.
func (e Envelope) Verify(selfDevice, senderPublicB64 string, nowMS int64) error {
	if e.SchemaVersion != SchemaVersion {
		return fmt.Errorf("信封协议版本不支持：%d", e.SchemaVersion)
	}
	if e.Recipient != selfDevice {
		return fmt.Errorf("信封的收件人不是本机")
	}
	if e.ExpiresAt <= nowMS {
		return fmt.Errorf("信封已过期")
	}
	if e.ExpiresAt-e.CreatedAt > maxTTLSecs*1000 {
		return fmt.Errorf("信封有效期超出上限")
	}
	if e.Enc != nil {
		if len(e.Fields) > 0 {
			return fmt.Errorf("加密信封不得同时携带明文字段")
		}
	} else if err := ValidateFields(e.Fields); err != nil {
		return err
	}
	return VerifySignature(senderPublicB64, e.SigningBytes(), e.Sig)
}

// Attestation is the delivery proof: the sender signs (message_id, recipient).
type Attestation struct {
	MessageID string `json:"message_id"`
	Recipient string `json:"recipient"`
	Sig       string `json:"sig"`
}

// NewAttestation signs a delivery proof.
func NewAttestation(identity Identity, messageID, recipient string) (Attestation, error) {
	sig, err := identity.Sign([]byte(messageID + "\x00" + recipient))
	if err != nil {
		return Attestation{}, err
	}
	return Attestation{MessageID: messageID, Recipient: recipient, Sig: sig}, nil
}

// Verify checks a delivery proof against the registered sender key.
func (a Attestation) Verify(messageID, recipient, senderPublicB64 string) error {
	if a.MessageID != messageID || a.Recipient != recipient {
		return fmt.Errorf("投递证明与信封不符")
	}
	return VerifySignature(senderPublicB64, []byte(messageID+"\x00"+recipient), a.Sig)
}

// newID returns a random message id.
func newID() string {
	var buf [16]byte
	_, _ = rand.Read(buf[:])
	return "fed-" + hex.EncodeToString(buf[:])
}

// ---------------------------------------------------------------------------
// Identity storage (keychain)
// ---------------------------------------------------------------------------

const (
	keychainService = "dev.pally.runtime"
	identityAccount = "federation-identity"
)

// LoadOrCreateIdentity reads the device identity from the keychain, creating
// one on first use.
func LoadOrCreateIdentity(deviceID string, nowMS int64) (Identity, error) {
	out, err := exec.Command("security", "find-generic-password",
		"-s", keychainService, "-a", identityAccount, "-w").Output()
	if err == nil {
		var id Identity
		if json.Unmarshal([]byte(strings.TrimSpace(string(out))), &id) == nil && id.Secret != "" {
			if id.EncSecret == "" {
				enc, genErr := Generate(id.DeviceID, id.CreatedAt)
				if genErr == nil {
					id.EncSecret = enc.EncSecret
				}
			}
			return id, nil
		}
	}
	id, err := Generate(deviceID, nowMS)
	if err != nil {
		return Identity{}, err
	}
	blob, _ := json.Marshal(id)
	_ = exec.Command("security", "add-generic-password", "-U",
		"-s", keychainService, "-a", identityAccount, "-w", string(blob)).Run()
	return id, nil
}
