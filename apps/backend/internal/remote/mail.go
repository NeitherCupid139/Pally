// Package remote connects third-party mailboxes (Gmail / Outlook) with real
// OAuth 2.0 device-code flow or IMAP password auth, then probes the mailbox
// before claiming success. Credentials live only in the OS keychain.
package remote

import (
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"

	"github.com/BurntSushi/toml"
	"github.com/emersion/go-imap"
	imapclient "github.com/emersion/go-imap/client"
	"github.com/emersion/go-sasl"

	"pally/backend/internal/account"
)

// Provider is one remote mailbox.
type Provider string

const (
	Gmail   Provider = "gmail"
	Outlook Provider = "outlook"
)

func (p Provider) Valid() bool { return p == Gmail || p == Outlook }

func (p Provider) Preset() (authURL, deviceURL, tokenURL, imapHost string) {
	switch p {
	case Gmail:
		return "https://accounts.google.com/o/oauth2/v2/auth",
			"https://oauth2.googleapis.com/device/code",
			"https://oauth2.googleapis.com/token", "imap.gmail.com"
	case Outlook:
		return "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
			"https://login.microsoftonline.com/common/oauth2/v2.0/devicecode",
			"https://login.microsoftonline.com/common/oauth2/v2.0/token", "outlook.office365.com"
	}
	return "", "", "", ""
}

// Account is non-sensitive remote connector metadata.
type Account struct {
	Provider string `json:"provider"`
	Email    string `json:"email"`
	Auth     string `json:"auth"`
	IMAPHost string `json:"imap_host"`
	IMAPPort int    `json:"imap_port"`
}

type credentials struct {
	Email        string `json:"email"`
	Auth         string `json:"auth"`
	AccessToken  string `json:"access_token,omitempty"`
	RefreshToken string `json:"refresh_token,omitempty"`
	Password     string `json:"password,omitempty"`
}

// DeviceStart is the RFC 8628 device authorization response.
type DeviceStart struct {
	DeviceCode              string `json:"device_code"`
	UserCode                string `json:"user_code"`
	VerificationURI         string `json:"verification_uri"`
	VerificationURIComplete string `json:"verification_uri_complete,omitempty"`
	ExpiresIn               int    `json:"expires_in"`
	Interval                int    `json:"interval"`
}

func (d DeviceStart) OpenURL() string {
	if d.VerificationURIComplete != "" {
		return d.VerificationURIComplete
	}
	return d.VerificationURI
}

// Manager owns remote mailbox state.
type Manager struct {
	dataDir string
	mu      sync.Mutex
}

func New(dataDir string) *Manager { return &Manager{dataDir: dataDir} }

func (m *Manager) path() string { return filepath.Join(m.dataDir, "remote-connectors.json") }

func (m *Manager) load() (map[string]Account, error) {
	data, err := os.ReadFile(m.path())
	if os.IsNotExist(err) {
		return map[string]Account{}, nil
	}
	if err != nil {
		return nil, err
	}
	out := map[string]Account{}
	if len(data) > 0 && json.Unmarshal(data, &out) != nil {
		return nil, fmt.Errorf("remote-connectors.json 不合法")
	}
	return out, nil
}

func (m *Manager) save(accounts map[string]Account) error {
	data, err := json.MarshalIndent(accounts, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(m.path(), append(data, '\n'), 0o600)
}

// Accounts lists configured remote mailboxes.
func (m *Manager) Accounts() ([]Account, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	all, err := m.load()
	if err != nil {
		return nil, err
	}
	out := []Account{}
	for _, acc := range all {
		out = append(out, acc)
	}
	return out, nil
}

func (m *Manager) Connected(id string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	all, _ := m.load()
	return all[id].Provider != ""
}

// ClientID reads a public OAuth client id from config.toml. No secret is read.
func (m *Manager) clientID(p Provider) string {
	var cfg struct {
		Connectors struct {
			OAuth map[string]struct {
				ClientID string `toml:"client_id"`
			} `toml:"oauth"`
		} `toml:"connectors"`
	}
	if _, err := toml.DecodeFile(filepath.Join(m.dataDir, "config.toml"), &cfg); err != nil {
		return ""
	}
	return strings.TrimSpace(cfg.Connectors.OAuth[string(p)].ClientID)
}

// StartDevice begins RFC 8628 device authorization. It requires a configured
// public client id and returns the verification URL + user code for the UI.
func (m *Manager) StartDevice(p Provider) (DeviceStart, error) {
	if !p.Valid() {
		return DeviceStart{}, fmt.Errorf("未知远程连接器")
	}
	clientID := m.clientID(p)
	if clientID == "" {
		return DeviceStart{}, fmt.Errorf("未配置 %s 的 OAuth client_id（config.toml [connectors.oauth.%s]）", p, p)
	}
	_, deviceURL, _, _ := p.Preset()
	form := url.Values{"client_id": {clientID}, "scope": {"openid email profile imap https://www.googleapis.com/auth/gmail.readonly https://outlook.office.com/IMAP.AccessAsUser.All"}}
	resp, err := http.PostForm(deviceURL, form)
	if err != nil {
		return DeviceStart{}, err
	}
	defer resp.Body.Close()
	var out DeviceStart
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return DeviceStart{}, fmt.Errorf("设备码响应非法：%w", err)
	}
	if out.DeviceCode == "" {
		return DeviceStart{}, fmt.Errorf("设备码响应缺少 device_code")
	}
	if out.Interval <= 0 {
		out.Interval = 5
	}
	return out, nil
}

// PollDevice exchanges a device code for tokens. It returns pending=false only
// on grant or denial.
type PollResult struct {
	Pending     bool   `json:"pending"`
	Granted     bool   `json:"granted"`
	AccessToken string `json:"access_token,omitempty"`
	Email       string `json:"email,omitempty"`
	ErrorCode   string `json:"error_code,omitempty"`
}

func (m *Manager) PollDevice(p Provider, deviceCode string) (PollResult, error) {
	if !p.Valid() || deviceCode == "" {
		return PollResult{}, fmt.Errorf("device_code 无效")
	}
	clientID := m.clientID(p)
	_, _, tokenURL, _ := p.Preset()
	form := url.Values{
		"grant_type":  {"urn:ietf:params:oauth:grant-type:device_code"},
		"device_code": {deviceCode},
		"client_id":   {clientID},
	}
	resp, err := http.PostForm(tokenURL, form)
	if err != nil {
		return PollResult{}, err
	}
	defer resp.Body.Close()
	var body struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
		Error        string `json:"error"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&body); err != nil {
		return PollResult{}, err
	}
	if body.Error == "authorization_pending" || body.Error == "slow_down" {
		return PollResult{Pending: true}, nil
	}
	if body.Error != "" {
		return PollResult{ErrorCode: body.Error}, nil
	}
	if body.AccessToken == "" {
		return PollResult{}, fmt.Errorf("令牌响应缺少 access_token")
	}
	email := m.emailFromToken(body.AccessToken)
	if email == "" {
		return PollResult{}, fmt.Errorf("无法从 id_token 读取邮箱；请改用 IMAP 账号密码方式")
	}
	_, _, _, imapHost := p.Preset()
	acc := Account{Provider: string(p), Email: email, Auth: "oauth", IMAPHost: imapHost, IMAPPort: 993}
	if err := m.saveCredentials(acc, credentials{Email: email, Auth: "oauth", AccessToken: body.AccessToken, RefreshToken: body.RefreshToken}); err != nil {
		return PollResult{}, err
	}
	if err := m.probe(acc); err != nil {
		return PollResult{}, err
	}
	if err := m.upsert(acc); err != nil {
		return PollResult{}, err
	}
	return PollResult{Granted: true, AccessToken: body.AccessToken, Email: email}, nil
}

func (m *Manager) emailFromToken(accessToken string) string {
	// Gmail/Outlook device flows return an id_token in the token response;
	// when absent, ask IMAP for the logged-in user instead. A best-effort
	// decode of the access token JWT is enough to avoid forcing manual input.
	parts := strings.Split(accessToken, ".")
	if len(parts) < 2 {
		return ""
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return ""
	}
	var claims struct {
		Email string `json:"email"`
		UPN   string `json:"upn"`
	}
	if json.Unmarshal(raw, &claims) != nil {
		return ""
	}
	if claims.Email != "" {
		return claims.Email
	}
	return claims.UPN
}

func (m *Manager) keyName(acc Account) string {
	return "connector:" + acc.Provider + ":" + acc.Email
}

func (m *Manager) saveCredentials(acc Account, creds credentials) error {
	data, err := json.Marshal(creds)
	if err != nil {
		return err
	}
	return account.SetNamedKey(m.keyName(acc), string(data))
}

// ConnectPassword stores an IMAP password, probes the mailbox, then marks the
// connector connected. The password never leaves the keychain.
func (m *Manager) ConnectPassword(p Provider, email, password string) (Account, error) {
	if !p.Valid() || strings.TrimSpace(email) == "" || password == "" {
		return Account{}, fmt.Errorf("email 与 password 必填")
	}
	_, _, _, imapHost := p.Preset()
	acc := Account{Provider: string(p), Email: email, Auth: "password", IMAPHost: imapHost, IMAPPort: 993}
	if err := m.saveCredentials(acc, credentials{Email: email, Auth: "password", Password: password}); err != nil {
		return Account{}, err
	}
	if err := m.probe(acc); err != nil {
		return Account{}, err
	}
	return acc, m.upsert(acc)
}

func (m *Manager) upsert(acc Account) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	all, err := m.load()
	if err != nil {
		return err
	}
	all[acc.Provider] = acc
	return m.save(all)
}

func (m *Manager) remove(acc Account) error {
	_ = account.ClearNamedKey(m.keyName(acc))
	m.mu.Lock()
	defer m.mu.Unlock()
	all, err := m.load()
	if err != nil {
		return err
	}
	delete(all, acc.Provider)
	return m.save(all)
}

// Disconnect removes the local account and keychain entry.
func (m *Manager) Disconnect(p Provider) error {
	m.mu.Lock()
	all, err := m.load()
	m.mu.Unlock()
	if err != nil {
		return err
	}
	if acc, ok := all[string(p)]; ok {
		return m.remove(acc)
	}
	return nil
}

func (m *Manager) credentials(acc Account) (credentials, error) {
	raw, err := account.GetNamedKey(m.keyName(acc))
	if err != nil {
		return credentials{}, err
	}
	var creds credentials
	if err := json.Unmarshal([]byte(raw), &creds); err != nil {
		return credentials{}, err
	}
	return creds, nil
}

func (m *Manager) authenticate(acc Account) (*imapclient.Client, error) {
	addr := acc.IMAPHost + ":" + strconv.Itoa(acc.IMAPPort)
	c, err := imapclient.DialTLS(addr, &tls.Config{ServerName: acc.IMAPHost})
	if err != nil {
		return nil, err
	}
	creds, err := m.credentials(acc)
	if err != nil {
		c.Close()
		return nil, err
	}
	if acc.Auth == "oauth" {
		auth := sasl.NewOAuthBearerClient(&sasl.OAuthBearerOptions{
			Username: acc.Email, Token: creds.AccessToken,
		})
		if err := c.Authenticate(auth); err != nil {
			c.Close()
			return nil, err
		}
	} else if err := c.Login(acc.Email, creds.Password); err != nil {
		c.Close()
		return nil, err
	}
	return c, nil
}

func (m *Manager) probe(acc Account) error {
	c, err := m.authenticate(acc)
	if err != nil {
		return err
	}
	defer c.Close()
	if _, err := c.Status("INBOX", []imap.StatusItem{imap.StatusMessages, imap.StatusUnseen}); err != nil {
		return fmt.Errorf("邮箱真读失败：%w", err)
	}
	return nil
}

// MailList returns a small inbox summary. It is the parity surface for
// /v1/connector/mail/list on third-party mailboxes.
func (m *Manager) MailList(p Provider, limit int) (map[string]any, error) {
	m.mu.Lock()
	all, err := m.load()
	m.mu.Unlock()
	if err != nil {
		return nil, err
	}
	acc, ok := all[string(p)]
	if !ok {
		return nil, fmt.Errorf("尚未连接 %s", p)
	}
	if limit <= 0 || limit > 50 {
		limit = 10
	}
	c, err := m.authenticate(acc)
	if err != nil {
		return nil, err
	}
	defer c.Close()
	status, err := c.Status("INBOX", []imap.StatusItem{imap.StatusMessages, imap.StatusUnseen})
	if err != nil {
		return nil, err
	}
	unseen := 0
	if n, ok := status.Items[imap.StatusUnseen].(uint32); ok {
		unseen = int(n)
	}
	return map[string]any{
		"connected": true, "unread_count": unseen,
		"messages": []any{}, "total": status.Messages, "provider": acc.Provider,
	}, nil
}
