// Package account reads the account session from the OS keychain.
//
// The session token never leaves the keychain for the UI: the backend reads it
// and reports only the non-sensitive summary (email, name, expiry). Login
// itself runs through the account service (apps/server) with a browser
// hand-off, which this backend has not ported.
package account

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"

	"github.com/google/uuid"
	"github.com/zalando/go-keyring"
	"strings"
	"time"
)

const service = "dev.pally.runtime"
const accountSessionKey = "account-session"

// Session is the stored account session.
type Session struct {
	Email     string `json:"email"`
	Name      string `json:"name"`
	Image     string `json:"image,omitempty"`
	UserID    string `json:"user_id"`
	ExpiresAt string `json:"expires_at,omitempty"`
	Base      string `json:"base,omitempty"`
}

// Summary is what the UI may see (never the token).
func (s Session) Summary() map[string]any {
	out := map[string]any{
		"authenticated": true,
		"email":         s.Email,
		"name":          s.Name,
		"user_id":       s.UserID,
	}
	if s.Image != "" {
		out["image"] = s.Image
	}
	if s.ExpiresAt != "" {
		out["expires_at"] = s.ExpiresAt
	}
	if s.Base != "" {
		out["base"] = s.Base
	}
	return out
}

// Stored reads the keychain entry; a missing entry means "not signed in".
func Stored() (*Session, error) {
	raw, err := keyring.Get(service, accountSessionKey)
	if err != nil {
		// Treat any keychain failure as "no session" rather than blocking settings.
		return nil, nil
	}
	var s Session
	if json.Unmarshal([]byte(strings.TrimSpace(raw)), &s) != nil {
		return nil, nil
	}
	return &s, nil
}

// Clear removes the stored session.
func Clear() error {
	_ = keyring.Delete(service, accountSessionKey)
	return nil
}

// SecretStatus reports whether the model API key is configured, without
// returning it. The value lives in the OS keychain (service dev.pally.runtime,
// account model-api-key), the same entry the Rust backend used.
func SecretStatus() map[string]any {
	out, err := keyring.Get(service, "model-api-key")
	if err != nil {
		return map[string]any{"configured": false, "length": nil, "backend": "keychain"}
	}
	length := len(strings.TrimSpace(out))
	return map[string]any{"configured": length > 0, "length": length, "backend": "keychain"}
}

// SetModelKey writes the model API key into the keychain.
func SetModelKey(value string) error {
	value = strings.TrimSpace(value)
	if value == "" {
		return fmt.Errorf("API Key 不能为空")
	}
	if err := keyring.Set(service, "model-api-key", value); err != nil {
		return fmt.Errorf("写入 Keychain 失败：%w", err)
	}
	return nil
}

// SetNamedKey writes a named keychain entry (model profiles / connectors).
func SetNamedKey(name, value string) error {
	name = strings.TrimSpace(name)
	value = strings.TrimSpace(value)
	if name == "" || value == "" {
		return fmt.Errorf("key 名称与值不能为空")
	}
	if err := keyring.Set(service, name, value); err != nil {
		return fmt.Errorf("写入 Keychain 失败：%w", err)
	}
	return nil
}

// GetNamedKey reads a named keychain entry.
func GetNamedKey(name string) (string, error) {
	out, err := keyring.Get(service, name)
	if err != nil {
		return "", fmt.Errorf("读取 Keychain 失败：%w", err)
	}
	return strings.TrimSpace(out), nil
}

// ClearNamedKey removes a named keychain entry.
func ClearNamedKey(name string) error {
	_ = keyring.Delete(service, name)
	return nil
}

// ClearModelKey removes the model API key from the keychain.
func ClearModelKey() error {
	_ = keyring.Delete(service, "model-api-key")
	return nil
}

// ---------------------------------------------------------------------------
// Login (browser hand-off + loopback callback)
// ---------------------------------------------------------------------------

// LoginStart binds a loopback listener and returns the account service's login
// URL. The browser completes OAuth and redirects back with a one-time token.
func LoginStart(baseURL, provider string) (loginURL string, wait func() (*Session, error), cancel func(), err error) {
	if strings.TrimSpace(baseURL) == "" {
		return "", nil, nil, fmt.Errorf("未配置账户服务：设置 PALLY_ACCOUNT_URL")
	}
	if !validProvider(provider) {
		return "", nil, nil, fmt.Errorf("provider 不合法")
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return "", nil, nil, fmt.Errorf("登录回环端口绑定失败：%w", err)
	}
	port := listener.Addr().(*net.TCPAddr).Port
	state := randomState()
	loginURL = fmt.Sprintf("%s/desktop/login?provider=%s&port=%d&state=%s",
		strings.TrimRight(baseURL, "/"), provider, port, state)
	cancelCh := make(chan struct{})
	waitFn := func() (*Session, error) {
		defer listener.Close()
		deadline := time.Now().Add(5 * time.Minute)
		for {
			remaining := time.Until(deadline)
			if remaining <= 0 {
				return nil, fmt.Errorf("登录超时（浏览器未完成授权）")
			}
			if conn, err := listener.(*net.TCPListener).Accept(); err == nil {
				_ = conn.SetReadDeadline(time.Now().Add(5 * time.Second))
				req, err := http.ReadRequest(bufio.NewReader(conn))
				if err == nil && req.URL.Path == "/callback" {
					params, _ := url.ParseQuery(req.URL.RawQuery)
					if params.Get("state") != state {
						respondHTML(conn, 400, "state 不匹配，已拒绝")
						conn.Close()
						continue
					}
					token := params.Get("token")
					if token == "" {
						respondHTML(conn, 400, "缺少一次性令牌")
						conn.Close()
						continue
					}
					session, err := verifyToken(baseURL, token)
					if err != nil {
						respondHTML(conn, 400, "登录未完成，请回到 Pally 重试。")
						conn.Close()
						return nil, err
					}
					respondHTML(conn, 200, "登录完成，可以关闭此页回到 Pally。")
					conn.Close()
					return session, nil
				}
				respondHTML(conn, 404, "无效的回调")
				conn.Close()
				continue
			}
			select {
			case <-cancelCh:
				return nil, fmt.Errorf("登录已取消")
			case <-time.After(200 * time.Millisecond):
			}
		}
	}
	cancelFn := func() {
		select {
		case <-cancelCh:
		default:
			close(cancelCh)
		}
		_ = listener.Close()
	}
	return loginURL, waitFn, cancelFn, nil
}

func validProvider(p string) bool {
	if p == "" {
		return false
	}
	for _, r := range p {
		if !(r >= 'a' && r <= 'z' || r >= '0' && r <= '9' || r == '-') {
			return false
		}
	}
	return true
}

func randomState() string {
	id, err := uuid.NewRandom()
	if err != nil {
		return ""
	}
	return id.String()
}

func respondHTML(conn net.Conn, status int, message string) {
	body := fmt.Sprintf("<!doctype html><meta charset=\"utf-8\"><title>Pally</title><p>%s</p>", message)
	head := fmt.Sprintf("HTTP/1.1 %d\r\ncontent-type: text/html; charset=utf-8\r\ncontent-length: %d\r\nconnection: close\r\n\r\n",
		status, len(body))
	_, _ = conn.Write([]byte(head + body))
}

// verifyToken exchanges the one-time token for a session and stores it.
func verifyToken(baseURL, token string) (*Session, error) {
	body, _ := json.Marshal(map[string]string{"token": token})
	resp, err := http.Post(strings.TrimRight(baseURL, "/")+"/api/auth/one-time-token/verify",
		"application/json", strings.NewReader(string(body)))
	if err != nil {
		return nil, fmt.Errorf("验证令牌失败：%w", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode >= 400 {
		var errOut map[string]any
		_ = json.Unmarshal(raw, &errOut)
		msg, _ := errOut["message"].(string)
		if msg == "" {
			msg = "一次性令牌无效或已过期"
		}
		return nil, fmt.Errorf("登录失败：%s", msg)
	}
	var out struct {
		User    map[string]any `json:"user"`
		Session struct {
			Token     string `json:"token"`
			ExpiresAt string `json:"expiresAt"`
		} `json:"session"`
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("解析登录响应失败：%w", err)
	}
	if out.Session.Token == "" {
		return nil, fmt.Errorf("登录响应缺少会话 token")
	}
	session := &Session{
		Email:     stringField(out.User, "email"),
		Name:      stringField(out.User, "name"),
		Image:     stringField(out.User, "image"),
		UserID:    stringField(out.User, "id"),
		ExpiresAt: out.Session.ExpiresAt,
		Base:      strings.TrimRight(baseURL, "/"),
	}
	if err := saveSession(session, out.Session.Token); err != nil {
		return nil, err
	}
	return session, nil
}

func stringField(m map[string]any, key string) string {
	v, _ := m[key].(string)
	return v
}

// saveSession stores the session (with token) in the keychain as one JSON blob.
func saveSession(s *Session, token string) error {
	blob, err := json.Marshal(map[string]any{
		"base": s.Base, "token": token, "user_id": s.UserID,
		"email": s.Email, "name": s.Name, "image": s.Image,
		"expires_at": s.ExpiresAt,
	})
	if err != nil {
		return err
	}
	if err := keyring.Set(service, accountSessionKey, string(blob)); err != nil {
		return fmt.Errorf("写入 Keychain 失败：%w", err)
	}
	return nil
}
