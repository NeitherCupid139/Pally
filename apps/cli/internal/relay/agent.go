// Package relay implements the agent side of Pally's data plane: an outbound
// WebSocket to /agent, HTTP request bridging to the local loopback API, and
// AES-256-GCM frame encryption. The relay only ever sees ciphertext when a
// client sets x-pally-enc (ADR-0013, ADR-0050).
package relay

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/cenkalti/backoff/v5"

	"github.com/gorilla/websocket"
	"golang.org/x/crypto/hkdf"
)

// Config is one outbound relay connection.
type Config struct {
	URL         string
	DeviceID    string
	Ticket      string
	LocalAddr   string
	InstanceKey []byte
}

// Agent bridges relay frames to the local CLI.
type Agent struct {
	cfg         Config
	write       sync.Mutex
	conn        *websocket.Conn
	abort       map[string]context.CancelFunc
	bridges     map[string]*websocket.Conn
	mu          sync.Mutex
	bridgeWrite sync.Mutex
}

func New(cfg Config) *Agent {
	return &Agent{cfg: cfg, abort: make(map[string]context.CancelFunc), bridges: make(map[string]*websocket.Conn)}
}

// Run keeps one relay connection alive until ctx is cancelled.
func (a *Agent) Run(ctx context.Context) {
	bo := backoff.NewExponentialBackOff()
	bo.InitialInterval = time.Second
	bo.MaxInterval = 30 * time.Second
	bo.RandomizationFactor = 0.2
	bo.Reset()

	for {
		if ctx.Err() != nil {
			return
		}
		err := a.once(ctx)
		if ctx.Err() != nil {
			return
		}
		if err != nil {
			log.Printf("relay: %v (reconnecting)", err)
		} else {
			bo.Reset()
		}
		delay := bo.NextBackOff()
		select {
		case <-ctx.Done():
			return
		case <-time.After(delay):
		}
	}
}

func (a *Agent) once(ctx context.Context) error {
	url := strings.TrimSuffix(a.cfg.URL, "/") + "/agent?device=" + a.cfg.DeviceID
	if strings.HasPrefix(url, "wss://") == false && strings.HasPrefix(url, "ws://") == false {
		return fmt.Errorf("relay URL 必须是 ws:// 或 wss://")
	}
	dialer := websocket.Dialer{HandshakeTimeout: 15 * time.Second}
	conn, _, err := dialer.DialContext(ctx, url, nil)
	if err != nil {
		return err
	}
	a.conn = conn
	defer func() {
		_ = conn.Close()
		a.conn = nil
		a.mu.Lock()
		for _, cancel := range a.abort {
			cancel()
		}
		a.abort = make(map[string]context.CancelFunc)
		for _, bridge := range a.bridges {
			_ = bridge.Close()
		}
		a.bridges = make(map[string]*websocket.Conn)
		a.mu.Unlock()
	}()
	if err := a.send(map[string]any{"t": "register", "ticket": a.cfg.Ticket}); err != nil {
		return err
	}
	for {
		_, data, err := conn.ReadMessage()
		if err != nil {
			return err
		}
		var frame map[string]any
		if json.Unmarshal(data, &frame) != nil {
			continue
		}
		switch str(frame["t"]) {
		case "registered":
			// relay accepted the ticket; nothing else to do
		case "hreq":
			go a.handleHReq(ctx, frame)
		case "hcancel":
			a.mu.Lock()
			if cancel, ok := a.abort[str(frame["id"])]; ok {
				cancel()
				delete(a.abort, str(frame["id"]))
			}
			a.mu.Unlock()
		case "wopen":
			a.handleWOpen(frame)
		case "wmsg":
			a.handleWMsg(frame)
		case "wclose":
			a.closeBridge(str(frame["id"]))
		}
	}
}

func (a *Agent) send(v any) error {
	data, err := json.Marshal(v)
	if err != nil {
		return err
	}
	a.write.Lock()
	defer a.write.Unlock()
	if a.conn == nil {
		return fmt.Errorf("relay disconnected")
	}
	return a.conn.WriteMessage(websocket.TextMessage, data)
}

func (a *Agent) handleHReq(ctx context.Context, frame map[string]any) {
	id := str(frame["id"])
	method := str(frame["method"])
	path := str(frame["path"])
	if path == "" || !strings.HasPrefix(path, "/") {
		path = "/" + path
	}
	headers := stringMap(frame["headers"])
	body, _ := base64.StdEncoding.DecodeString(str(frame["b"]))

	encMode := strings.ToLower(headers["x-pally-enc"])
	frames := encMode == "a256gcm-frames"
	enc := frames || encMode == "a256gcm"
	extra := map[string]string{}
	if enc {
		deviceID := headers["x-pally-device"]
		if deviceID == "" {
			_ = a.send(map[string]any{"t": "herr", "id": id, "message": "e2e: missing device"})
			return
		}
		key, err := frameKey(a.cfg.InstanceKey, deviceID)
		if err != nil {
			_ = a.send(map[string]any{"t": "herr", "id": id, "message": "e2e: bad key"})
			return
		}
		plain, err := openE2E(key, path, body, frames)
		if err != nil {
			_ = a.send(map[string]any{"t": "herr", "id": id, "message": "e2e: decrypt failed"})
			return
		}
		body = plain
		if _, ok := headers["x-pally-token"]; ok {
			_ = a.send(map[string]any{"t": "herr", "id": id, "message": "e2e: plaintext ticket forbidden"})
			return
		}
		if encoded := headers["x-pally-token-enc"]; encoded != "" {
			ciphertext, err := base64.StdEncoding.DecodeString(encoded)
			if err != nil {
				_ = a.send(map[string]any{"t": "herr", "id": id, "message": "e2e: invalid ticket"})
				return
			}
			tokenBytes, err := openE2E(key, "pally-auth-v1:"+path, ciphertext, false)
			if err != nil || len(tokenBytes) == 0 {
				_ = a.send(map[string]any{"t": "herr", "id": id, "message": "e2e: invalid ticket"})
				return
			}
			extra["x-pally-token"] = string(tokenBytes)
		}
		extra["x-pally-enc"] = encMode
		extra["content-type"] = "application/json"
	}

	callCtx, cancel := context.WithCancel(ctx)
	a.mu.Lock()
	a.abort[id] = cancel
	a.mu.Unlock()
	defer func() {
		cancel()
		a.mu.Lock()
		delete(a.abort, id)
		a.mu.Unlock()
	}()

	addr := "http://" + a.cfg.LocalAddr + path
	req, err := http.NewRequestWithContext(callCtx, method, addr, bytes.NewReader(body))
	if err != nil {
		_ = a.send(map[string]any{"t": "herr", "id": id, "message": err.Error()})
		return
	}
	for k, v := range headers {
		if k == "content-length" || k == "x-pally-token-enc" || (enc && (k == "content-type" || k == "x-pally-token")) {
			continue
		}
		req.Header.Set(k, v)
	}
	for k, v := range extra {
		req.Header.Set(k, v)
	}
	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		_ = a.send(map[string]any{"t": "herr", "id": id, "message": err.Error()})
		return
	}
	defer resp.Body.Close()

	respHeaders := map[string]string{}
	for k, values := range resp.Header {
		if strings.EqualFold(k, "Content-Length") || strings.EqualFold(k, "Connection") {
			continue
		}
		if len(values) > 0 {
			respHeaders[k] = values[0]
		}
	}
	for k, v := range extra {
		respHeaders[k] = v
	}
	if err := a.send(map[string]any{"t": "hres", "id": id, "status": resp.StatusCode, "headers": respHeaders}); err != nil {
		return
	}

	buf := make([]byte, 32*1024)
	for {
		n, readErr := resp.Body.Read(buf)
		if n > 0 {
			payload := append([]byte(nil), buf[:n]...)
			if enc {
				key, _ := frameKey(a.cfg.InstanceKey, headers["x-pally-device"])
				sealed, err := sealE2E(key, path, payload)
				if err != nil {
					_ = a.send(map[string]any{"t": "herr", "id": id, "message": "e2e: encrypt failed"})
					return
				}
				if frames {
					sealed = withFrameLen(sealed)
				}
				payload = sealed
			}
			if err := a.send(map[string]any{"t": "hchunk", "id": id, "b": base64.StdEncoding.EncodeToString(payload)}); err != nil {
				return
			}
		}
		if readErr == io.EOF {
			_ = a.send(map[string]any{"t": "hend", "id": id})
			return
		}
		if readErr != nil {
			_ = a.send(map[string]any{"t": "herr", "id": id, "message": readErr.Error()})
			return
		}
	}
}

// handleWOpen dials the local WebSocket with only the client's own auth
// headers. The agent never injects its owner token into a bridged socket.
func (a *Agent) handleWOpen(frame map[string]any) {
	id := str(frame["id"])
	path := str(frame["path"])
	if path == "" || !strings.HasPrefix(path, "/") {
		path = "/" + path
	}
	header := http.Header{}
	for k, v := range stringMap(frame["headers"]) {
		switch strings.ToLower(k) {
		case "x-pally-token", "x-pally-token-enc", "x-pally-device", "x-pally-native":
			header.Set(k, v)
		}
	}
	url := "ws://" + a.cfg.LocalAddr + path
	conn, _, err := websocket.DefaultDialer.Dial(url, header)
	if err != nil {
		_ = a.send(map[string]any{"t": "werr", "id": id, "message": err.Error()})
		return
	}
	a.mu.Lock()
	a.bridges[id] = conn
	a.mu.Unlock()
	if err := a.send(map[string]any{"t": "wopened", "id": id}); err != nil {
		a.closeBridge(id)
		return
	}
	go func() {
		for {
			kind, data, err := conn.ReadMessage()
			if err != nil {
				a.closeBridge(id)
				return
			}
			frame := map[string]any{"t": "wmsg", "id": id}
			if kind == websocket.BinaryMessage {
				frame["b"] = base64.StdEncoding.EncodeToString(data)
			} else {
				frame["s"] = string(data)
			}
			if err := a.send(frame); err != nil {
				return
			}
		}
	}()
}

func (a *Agent) handleWMsg(frame map[string]any) {
	id := str(frame["id"])
	a.mu.Lock()
	conn := a.bridges[id]
	a.mu.Unlock()
	if conn == nil {
		return
	}
	if encoded := str(frame["b"]); encoded != "" {
		data, err := base64.StdEncoding.DecodeString(encoded)
		if err == nil {
			a.bridgeWrite.Lock()
			_ = conn.WriteMessage(websocket.BinaryMessage, data)
			a.bridgeWrite.Unlock()
		}
		return
	}
	a.bridgeWrite.Lock()
	_ = conn.WriteMessage(websocket.TextMessage, []byte(str(frame["s"])))
	a.bridgeWrite.Unlock()
}

func (a *Agent) closeBridge(id string) {
	a.mu.Lock()
	conn := a.bridges[id]
	delete(a.bridges, id)
	a.mu.Unlock()
	if conn != nil {
		_ = conn.Close()
	}
}

// frameKey derives the same e2e_root as the Rust backend:
// HKDF-SHA256(ikm=instance_key, salt=device_id, info="pally-e2e-v1").
func frameKey(instanceKey []byte, deviceID string) ([]byte, error) {
	h := hkdf.New(sha256.New, instanceKey, []byte(deviceID), []byte("pally-e2e-v1"))
	key := make([]byte, 32)
	if _, err := io.ReadFull(h, key); err != nil {
		return nil, err
	}
	return key, nil
}

func sealE2E(key []byte, aad string, plaintext []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	return gcm.Seal(nonce, nonce, plaintext, []byte(aad)), nil
}

func openE2E(key []byte, aad string, body []byte, framed bool) ([]byte, error) {
	if framed {
		var out []byte
		for len(body) >= 4 {
			size := int(binary.BigEndian.Uint32(body[:4]))
			body = body[4:]
			if size <= 0 || size > len(body) {
				return nil, fmt.Errorf("bad frame length")
			}
			plain, err := openOne(key, aad, body[:size])
			if err != nil {
				return nil, err
			}
			out = append(out, plain...)
			body = body[size:]
		}
		if len(body) != 0 {
			return nil, fmt.Errorf("trailing frame bytes")
		}
		return out, nil
	}
	return openOne(key, aad, body)
}

func openOne(key []byte, aad string, body []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	if len(body) < gcm.NonceSize()+gcm.Overhead() {
		return nil, fmt.Errorf("ciphertext too short")
	}
	nonce, ct := body[:gcm.NonceSize()], body[gcm.NonceSize():]
	return gcm.Open(nil, nonce, ct, []byte(aad))
}

func withFrameLen(body []byte) []byte {
	out := make([]byte, 4+len(body))
	binary.BigEndian.PutUint32(out[:4], uint32(len(body)))
	copy(out[4:], body)
	return out
}

func str(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	return ""
}

func stringMap(v any) map[string]string {
	out := map[string]string{}
	if m, ok := v.(map[string]any); ok {
		for k, value := range m {
			if s, ok := value.(string); ok {
				out[k] = s
			}
		}
	}
	return out
}

// HexKey is useful for tests and diagnostics without exposing the key.
func HexKey(key []byte) string { return hex.EncodeToString(key) }
