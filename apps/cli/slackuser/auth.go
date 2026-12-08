// [INPUT]: 依赖 Slack OAuth v2 与 PKCE（RFC 7636），只用标准库发请求
// [OUTPUT]: 导出 OAuthConfig、Credentials、授权 URL、回环回调与令牌交换/刷新
// [POS]: apps/cli/slackuser 的用户身份授权实现；桌面壳只传配置并展示状态
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

package slackuser

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// DefaultRedirect is the loopback callback registered in the Slack app.
const DefaultRedirect = "http://127.0.0.1:63141/slack/callback"

// UserScopes is the minimum scope set for the desktop Slack client.
var UserScopes = []string{
	"channels:read", "channels:history",
	"groups:read", "groups:history",
	"im:read", "im:history",
	"mpim:read", "mpim:history",
	"chat:write", "users:read", "search:read",
}

// OAuthConfig describes a public Slack client.
type OAuthConfig struct {
	ClientID    string
	RedirectURL string
	Scopes      []string
}

// Credentials is the stored user identity. AccessToken is xoxp; RefreshToken
// is xoxr when the app uses token rotation.
type Credentials struct {
	AccessToken  string `json:"access_token"`
	RefreshToken string `json:"refresh_token,omitempty"`
	ExpiresAt    int64  `json:"expires_at,omitempty"` // unix milliseconds
	Scope        string `json:"scope,omitempty"`
	ClientID     string `json:"client_id,omitempty"`
}

// Flow is one PKCE authorization in progress.
type Flow struct {
	URL      string
	state    string
	verifier string
	cfg      OAuthConfig
	server   *http.Server
	result   chan callback
	done     chan struct{}
}

type callback struct {
	code string
	err  error
}

// StartFlow starts the loopback callback server and builds the authorize URL.
// The caller opens Flow.URL in the system browser and then calls Wait.
func StartFlow(cfg OAuthConfig) (*Flow, error) {
	cfg.ClientID = strings.TrimSpace(cfg.ClientID)
	if cfg.ClientID == "" {
		return nil, fmt.Errorf("请填写 Slack 的 Client ID")
	}
	if cfg.RedirectURL == "" {
		cfg.RedirectURL = DefaultRedirect
	}
	if err := validateRedirect(cfg.RedirectURL); err != nil {
		return nil, err
	}
	if len(cfg.Scopes) == 0 {
		cfg.Scopes = UserScopes
	}
	verifier, challenge, err := pkcePair()
	if err != nil {
		return nil, err
	}
	state, err := randomToken(16)
	if err != nil {
		return nil, err
	}
	result := make(chan callback, 1)
	done := make(chan struct{})
	u, _ := url.Parse(cfg.RedirectURL)
	mux := http.NewServeMux()
	mux.HandleFunc(u.Path, func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		select {
		case <-done:
			http.Error(w, "expired", http.StatusGone)
			return
		default:
		}
		if q.Get("state") != state {
			select {
			case result <- callback{err: errors.New("Slack 回调 state 不匹配")}:
			default:
			}
			http.Error(w, "invalid state", http.StatusBadRequest)
			return
		}
		if e := q.Get("error"); e != "" {
			select {
			case result <- callback{err: fmt.Errorf("Slack 授权失败：%s", e)}:
			default:
			}
			_, _ = io.WriteString(w, "授权失败，可关闭此页面。")
			return
		}
		code := q.Get("code")
		if code == "" {
			http.Error(w, "missing code", http.StatusBadRequest)
			return
		}
		select {
		case result <- callback{code: code}:
		default:
		}
		_, _ = io.WriteString(w, "授权完成，可关闭此页面。")
	})
	server := &http.Server{Addr: u.Host, Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	listener, err := net.Listen("tcp", u.Host)
	if err != nil {
		return nil, fmt.Errorf("监听授权回调失败：%w", err)
	}
	f := &Flow{state: state, verifier: verifier, cfg: cfg, server: server, result: result, done: done}
	go func() { _ = server.Serve(listener) }()

	authorize := url.Values{}
	authorize.Set("client_id", cfg.ClientID)
	authorize.Set("user_scope", strings.Join(cfg.Scopes, " "))
	authorize.Set("redirect_uri", cfg.RedirectURL)
	authorize.Set("code_challenge", challenge)
	authorize.Set("code_challenge_method", "S256")
	authorize.Set("state", state)
	f.URL = "https://slack.com/oauth/v2/authorize?" + authorize.Encode()
	return f, nil
}

// Wait waits for the browser callback and exchanges the code for credentials.
func (f *Flow) Wait(ctx context.Context) (Credentials, error) {
	defer f.Close()
	select {
	case cb := <-f.result:
		if cb.err != nil {
			return Credentials{}, cb.err
		}
		return Exchange(ctx, f.cfg, cb.code, f.verifier)
	case <-ctx.Done():
		return Credentials{}, ctx.Err()
	}
}

// Close stops the callback server.
func (f *Flow) Close() {
	if f == nil {
		return
	}
	select {
	case <-f.done:
		return
	default:
		close(f.done)
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	_ = f.server.Shutdown(ctx)
}

// Exchange trades a PKCE code for a user token. Public clients send no secret.
func Exchange(ctx context.Context, cfg OAuthConfig, code, verifier string) (Credentials, error) {
	values := url.Values{
		"client_id":     {cfg.ClientID},
		"code":          {code},
		"code_verifier": {verifier},
		"redirect_uri":  {cfg.RedirectURL},
	}
	resp, err := callOAuth(ctx, "oauth.v2.access", values)
	if err != nil {
		return Credentials{}, err
	}
	user, _ := resp["authed_user"].(map[string]any)
	token, _ := user["access_token"].(string)
	if !strings.HasPrefix(token, "xoxp-") {
		return Credentials{}, fmt.Errorf("Slack 未返回用户 token")
	}
	creds := Credentials{
		AccessToken: token,
		Scope:       oauthScope(user["scope"]),
		ClientID:    cfg.ClientID,
	}
	creds.RefreshToken, _ = user["refresh_token"].(string)
	if expires, ok := user["expires_in"].(float64); ok && expires > 0 {
		creds.ExpiresAt = time.Now().Add(time.Duration(expires) * time.Second).UnixMilli()
	}
	return creds, nil
}

// Refresh renews a rotating user token. PKCE arguments are not used here.
func Refresh(ctx context.Context, creds Credentials) (Credentials, error) {
	if creds.RefreshToken == "" {
		return Credentials{}, fmt.Errorf("当前授权没有 refresh token")
	}
	values := url.Values{
		"client_id":     {creds.ClientID},
		"grant_type":    {"refresh_token"},
		"refresh_token": {creds.RefreshToken},
	}
	resp, err := callOAuth(ctx, "oauth.v2.access", values)
	if err != nil {
		return Credentials{}, err
	}
	user, _ := resp["authed_user"].(map[string]any)
	next := Credentials{
		RefreshToken: creds.RefreshToken,
		ClientID:     creds.ClientID,
		Scope:        creds.Scope,
	}
	if token, ok := user["access_token"].(string); ok && token != "" {
		next.AccessToken = token
	} else {
		next.AccessToken = creds.AccessToken
	}
	if token, ok := user["refresh_token"].(string); ok && token != "" {
		next.RefreshToken = token
	}
	if scope := oauthScope(user["scope"]); scope != "" {
		next.Scope = scope
	}
	if expires, ok := user["expires_in"].(float64); ok && expires > 0 {
		next.ExpiresAt = time.Now().Add(time.Duration(expires) * time.Second).UnixMilli()
	}
	return next, nil
}

func callOAuth(ctx context.Context, method string, values url.Values) (map[string]any, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost,
		"https://slack.com/api/"+method, strings.NewReader(values.Encode()))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := (&http.Client{Timeout: 30 * time.Second}).Do(req)
	if err != nil {
		return nil, fmt.Errorf("Slack 授权请求失败：%w", err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("解析 Slack 授权响应失败：%w", err)
	}
	if ok, _ := out["ok"].(bool); !ok {
		reason, _ := out["error"].(string)
		if reason == "" {
			reason = "未知错误"
		}
		return nil, fmt.Errorf("Slack 授权失败：%s", reason)
	}
	return out, nil
}

func oauthScope(v any) string {
	switch scope := v.(type) {
	case string:
		return scope
	case []any:
		parts := make([]string, 0, len(scope))
		for _, item := range scope {
			if s, ok := item.(string); ok {
				parts = append(parts, s)
			}
		}
		return strings.Join(parts, ",")
	}
	return ""
}

func pkcePair() (verifier, challenge string, err error) {
	verifier, err = randomToken(32)
	if err != nil {
		return "", "", err
	}
	sum := sha256.Sum256([]byte(verifier))
	return verifier, base64.RawURLEncoding.EncodeToString(sum[:]), nil
}

func randomToken(n int) (string, error) {
	buf := make([]byte, n)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}

func validateRedirect(raw string) error {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "http" || u.Path == "" {
		return fmt.Errorf("回调地址必须是带路径的 http 回环地址")
	}
	host, port, err := net.SplitHostPort(u.Host)
	if err != nil {
		return fmt.Errorf("回调地址必须包含显式端口")
	}
	if _, err := strconv.Atoi(port); err != nil {
		return fmt.Errorf("回调端口不合法")
	}
	ip := net.ParseIP(host)
	if !ip.IsLoopback() && !strings.EqualFold(host, "localhost") {
		return fmt.Errorf("回调地址必须指向本机")
	}
	return nil
}
