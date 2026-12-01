// Package im is the IM channel layer: connect a provider, list chats, read and
// send messages. Credentials live only in the OS keychain; im.json holds
// non-sensitive metadata. Connecting is proven by fetching a real token, never
// by flipping a flag.
//
// Feishu/Lark (REST) and Telegram (Bot API) are ported. DingTalk, WeChat and
// Slack need long-connection/QR flows and answer honestly as not ported.
package im

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"golang.org/x/sync/errgroup"

	"pally/cli/internal/im/wechat"
)

// Provider is one IM platform.
type Provider string

const (
	Feishu   Provider = "feishu"
	Lark     Provider = "lark"
	DingTalk Provider = "dingtalk"
	WeChat   Provider = "wechat"
	Telegram Provider = "telegram"
	Slack    Provider = "slack"
)

// All lists every provider in display order.
func All() []Provider {
	return []Provider{Feishu, Lark, DingTalk, WeChat, Telegram, Slack}
}

// Label is the human name.
func (p Provider) Label() string {
	switch p {
	case Feishu:
		return "飞书"
	case Lark:
		return "Lark"
	case DingTalk:
		return "钉钉"
	case WeChat:
		return "微信"
	case Telegram:
		return "Telegram"
	case Slack:
		return "Slack"
	}
	return string(p)
}

// Ported reports whether this backend carries the provider's client.
func (p Provider) Ported() bool {
	return p == Feishu || p == Lark || p == Telegram || p == Slack || p == DingTalk || p == WeChat
}

// Account is the non-sensitive connection metadata.
type Account struct {
	AppID   string `json:"app_id"`
	Domain  string `json:"domain,omitempty"`
	BaseURL string `json:"base_url,omitempty"`
	AddedAt int64  `json:"added_at"`
}

// Chat is one conversation.
type Chat struct {
	ChatID      string `json:"chat_id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	ChatMode    string `json:"chat_mode"`
	ChatType    string `json:"chat_type"`
	External    bool   `json:"external"`
	Cached      bool   `json:"cached"`
}

// Message is one normalized message.
type Message struct {
	MessageID  string `json:"message_id"`
	ChatID     string `json:"chat_id"`
	Sender     string `json:"sender"`
	SenderType string `json:"sender_type"`
	Outgoing   bool   `json:"outgoing"`
	MsgType    string `json:"msg_type"`
	Text       string `json:"text"`
	CreatedAt  int64  `json:"created_at"`
}

// file is the im.json shape.
type file struct {
	Providers map[string]Account `json:"providers,omitempty"`
	Bindings  map[string]string  `json:"bindings,omitempty"`
}

// Manager owns im.json and the keychain entries.
type Manager struct {
	mu     sync.Mutex
	path   string
	http   *http.Client
	caches map[Provider]*channelCache
	// onInbound is the auto-reply hook: a new inbound text of a bound
	// assistant. Nil disables auto-reply (the panel still shows the cache).
	onInbound func(provider Provider, botID string, chatID, text string)
	// listeners marks providers already polling.
	listeners map[Provider]bool
	// wechat is the iLink client (QR login + long polling).
	wechat *wechat.Client
	// slackPolling marks the Socket Mode listener running.
	slackPolling bool
	// dingtalkPolling marks the Stream Mode listener running.
	dingtalkPolling bool
	// listeners run until Close cancels ctx.
	ctx    context.Context
	cancel context.CancelFunc
	group  *errgroup.Group
}

// channelCache is the in-process conversation/message cache of one provider.
// Conversations only exist after a message was received (Telegram/Slack/
// DingTalk have no list API); Feishu also fills it from its chat list.
type channelCache struct {
	mu     sync.Mutex
	chats  []Chat
	byChat map[string][]Message
	seen   map[string]bool
}

// Open loads the manager rooted at a data directory.
func Open(dataDir string) (*Manager, error) {
	return &Manager{
		path:   filepath.Join(dataDir, "im.json"),
		http:   &http.Client{Timeout: 20 * time.Second},
		caches: map[Provider]*channelCache{},
		wechat: wechat.New(dataDir),
	}, nil
}

// SetInboundHook installs the auto-reply callback.
func (m *Manager) SetInboundHook(hook func(provider Provider, botID string, chatID, text string)) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.onInbound = hook
}

// Close stops every listener and waits for its goroutines to exit.
func (m *Manager) Close() error {
	m.mu.Lock()
	cancel, group := m.cancel, m.group
	m.mu.Unlock()
	if cancel == nil {
		return nil
	}
	cancel()
	if group == nil {
		return nil
	}
	return group.Wait()
}

// cache returns (creating if needed) the provider's cache.
func (m *Manager) cache(provider Provider) *channelCache {
	m.mu.Lock()
	defer m.mu.Unlock()
	c := m.caches[provider]
	if c == nil {
		c = &channelCache{byChat: map[string][]Message{}, seen: map[string]bool{}}
		m.caches[provider] = c
	}
	return c
}

func (m *Manager) load() (file, error) {
	data, err := os.ReadFile(m.path)
	if errors.Is(err, os.ErrNotExist) {
		return file{}, nil
	}
	if err != nil {
		return file{}, err
	}
	var f file
	if len(data) == 0 {
		return file{}, nil
	}
	if err := json.Unmarshal(data, &f); err != nil {
		return file{}, fmt.Errorf("im.json 不合法：%w", err)
	}
	return f, nil
}

func (m *Manager) save(f file) error {
	data, err := json.MarshalIndent(f, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(m.path), 0o700); err != nil {
		return err
	}
	return os.WriteFile(m.path, append(data, '\n'), 0o600)
}

func (m *Manager) dataDir() string { return filepath.Dir(m.path) }

// secretAccount names the keychain entry for one connection.
func secretAccount(provider Provider, appID string) string {
	return fmt.Sprintf("im-%s:%s", provider, appID)
}

// readSecret reads the app secret from the keychain.
func readSecret(provider Provider, appID string) (string, bool) {
	out, err := exec.Command("security", "find-generic-password",
		"-s", "dev.pally.runtime", "-a", secretAccount(provider, appID), "-w").Output()
	if err != nil {
		return "", false
	}
	value := strings.TrimSpace(string(out))
	return value, value != ""
}

// writeSecret stores the app secret in the keychain.
func writeSecret(provider Provider, appID, secret string) error {
	if err := exec.Command("security", "add-generic-password", "-U",
		"-s", "dev.pally.runtime", "-a", secretAccount(provider, appID), "-w", secret).Run(); err != nil {
		return fmt.Errorf("写入 Keychain 失败：%w", err)
	}
	return nil
}

// Status reports every provider's connection state.
func (m *Manager) Status() map[string]any {
	m.mu.Lock()
	defer m.mu.Unlock()
	f, err := m.load()
	if err != nil {
		return map[string]any{"provider": "feishu", "connected": false, "account": nil, "providers": []any{}}
	}
	providers := []map[string]any{}
	for _, p := range All() {
		account, ok := f.Providers[string(p)]
		connected := false
		if ok {
			if _, hasSecret := readSecret(p, account.AppID); hasSecret {
				connected = true
			}
		}
		entry := map[string]any{
			"provider": string(p), "connected": connected,
			"account": nil, "bot_id": nil,
		}
		if ok {
			entry["account"] = account
		}
		if bot, bound := f.Bindings[string(p)]; bound {
			entry["bot_id"] = bot
		}
		providers = append(providers, entry)
	}
	first := providers[0]
	return map[string]any{
		"provider": first["provider"], "connected": first["connected"],
		"account": first["account"], "providers": providers,
	}
}

// Bind ties a provider to an assistant (or unbinds with an empty id).
func (m *Manager) Bind(provider Provider, botID string) (map[string]any, error) {
	if botID != "" {
		if len(botID) > 128 || !validBotID(botID) {
			return nil, fmt.Errorf("助理 ID 不合法：只允许字母数字与 - _ .，最长 128")
		}
	}
	m.mu.Lock()
	f, err := m.load()
	if err != nil {
		m.mu.Unlock()
		return nil, err
	}
	if f.Bindings == nil {
		f.Bindings = map[string]string{}
	}
	if botID == "" {
		delete(f.Bindings, string(provider))
	} else {
		f.Bindings[string(provider)] = botID
	}
	err = m.save(f)
	m.mu.Unlock()
	if err != nil {
		return nil, err
	}
	return m.Status(), nil
}

func validBotID(id string) bool {
	for _, r := range id {
		if !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-' || r == '_' || r == '.') {
			return false
		}
	}
	return true
}

// Connect proves the credentials by fetching a real token, then stores them.
func (m *Manager) Connect(provider Provider, appID, appSecret, appSecret2, domain string) (map[string]any, error) {
	if provider == WeChat {
		return nil, fmt.Errorf("微信不支持手动填写凭据，请用扫码连接")
	}
	if !provider.Ported() {
		return nil, fmt.Errorf("%s 的连接流程尚未移植（需要长连接 / 扫码协议）", provider.Label())
	}
	appID = strings.TrimSpace(appID)
	appSecret = strings.TrimSpace(appSecret)
	if provider == Telegram {
		if appSecret == "" {
			return nil, fmt.Errorf("请填写 Telegram 的 Bot Token")
		}
		username, err := m.telegramGetMe(appSecret)
		if err != nil {
			return nil, err
		}
		if username == "" {
			return nil, fmt.Errorf("Telegram bot 未设置 username，请先在 BotFather 设置")
		}
		appID = "@" + username
	} else {
		if appID == "" {
			return nil, fmt.Errorf("请填写%s的 App ID", provider.Label())
		}
		if appSecret == "" {
			return nil, fmt.Errorf("请填写%s的 App Secret", provider.Label())
		}
	}
	if provider == Feishu || provider == Lark {
		if _, err := m.feishuToken(provider, domain, appID, appSecret); err != nil {
			return nil, err
		}
	}
	if provider == DingTalk {
		if appID == "" {
			return nil, fmt.Errorf("请填写钉钉的 AppKey")
		}
		if appSecret == "" {
			return nil, fmt.Errorf("请填写钉钉的 App Secret")
		}
		if _, err := m.dingtalkToken(appID, appSecret); err != nil {
			return nil, err
		}
	}
	if provider == Slack {
		if appID == "" {
			return nil, fmt.Errorf("请填写 Slack 的 Bot Token (xoxb-)")
		}
		if strings.TrimSpace(appSecret2) == "" {
			return nil, fmt.Errorf("请填写 Slack 的 App-Level Token (xapp-)")
		}
		team, err := m.slackAuthTest(appID)
		if err != nil {
			return nil, err
		}
		blob, _ := json.Marshal(map[string]string{"bot": appID, "app": strings.TrimSpace(appSecret2)})
		appID = team
		appSecret = string(blob)
	}
	if err := writeSecret(provider, appID, appSecret); err != nil {
		return nil, err
	}
	m.mu.Lock()
	f, err := m.load()
	if err != nil {
		m.mu.Unlock()
		return nil, err
	}
	if f.Providers == nil {
		f.Providers = map[string]Account{}
	}
	f.Providers[string(provider)] = Account{
		AppID: appID, Domain: domain, AddedAt: time.Now().UnixMilli(),
	}
	err = m.save(f)
	m.mu.Unlock()
	if err != nil {
		return nil, err
	}
	return m.Status(), nil
}

// Disconnect drops the connection and its keychain entry.
func (m *Manager) Disconnect(provider Provider) (map[string]any, error) {
	m.mu.Lock()
	f, err := m.load()
	if err != nil {
		m.mu.Unlock()
		return nil, err
	}
	if account, ok := f.Providers[string(provider)]; ok {
		_ = exec.Command("security", "delete-generic-password",
			"-s", "dev.pally.runtime", "-a", secretAccount(provider, account.AppID)).Run()
		delete(f.Providers, string(provider))
	}
	delete(f.Bindings, string(provider))
	err = m.save(f)
	m.mu.Unlock()
	if err != nil {
		return nil, err
	}
	return m.Status(), nil
}

// Chats lists a provider's conversations.
func (m *Manager) Chats(provider Provider) (map[string]any, error) {
	if provider == Feishu || provider == Lark {
		return m.feishuChats(provider)
	}
	if provider == WeChat {
		return map[string]any{"chats": m.wechat.Chats(), "has_more": false}, nil
	}
	if provider == Telegram || provider == Slack || provider == DingTalk {
		c := m.cache(provider)
		c.mu.Lock()
		chats := append([]Chat{}, c.chats...)
		c.mu.Unlock()
		return map[string]any{"chats": chats, "has_more": false}, nil
	}
	return nil, fmt.Errorf("%s 的会话列表尚未移植", provider.Label())
}

// Messages reads a conversation's history.
func (m *Manager) Messages(provider Provider, chatID string) (map[string]any, error) {
	chatID = strings.TrimSpace(chatID)
	if chatID == "" {
		return nil, fmt.Errorf("缺少会话 ID")
	}
	if provider == Feishu || provider == Lark {
		return m.feishuMessages(provider, chatID)
	}
	if provider == WeChat {
		return map[string]any{"messages": m.wechat.Messages(chatID), "has_more": false}, nil
	}
	if provider == Telegram || provider == Slack || provider == DingTalk {
		c := m.cache(provider)
		c.mu.Lock()
		messages := append([]Message{}, c.byChat[chatID]...)
		c.mu.Unlock()
		return map[string]any{"messages": messages, "has_more": false}, nil
	}
	return nil, fmt.Errorf("%s 的消息读取尚未移植", provider.Label())
}

// Send posts a text message.
func (m *Manager) Send(provider Provider, chatID, text string) (map[string]any, error) {
	chatID = strings.TrimSpace(chatID)
	text = strings.TrimSpace(text)
	if chatID == "" || text == "" {
		return nil, fmt.Errorf("会话 ID 与正文都不能为空")
	}
	if provider == Feishu || provider == Lark {
		return m.feishuSend(provider, chatID, text)
	}
	if provider == Telegram {
		return m.telegramSend(chatID, text)
	}
	if provider == Slack {
		return m.slackSend(chatID, text)
	}
	if provider == WeChat {
		return m.wechat.Send(chatID, text)
	}
	if provider == DingTalk {
		return m.dingtalkSend(chatID, text)
	}
	return nil, fmt.Errorf("%s 的发送尚未移植", provider.Label())
}

// ---------------------------------------------------------------------------
// Feishu / Lark REST
// ---------------------------------------------------------------------------

func feishuBase(provider Provider, domain string) string {
	if provider == Lark || domain == "lark" {
		return "https://open.larksuite.com"
	}
	return "https://open.feishu.cn"
}

func (m *Manager) feishuToken(provider Provider, domain, appID, appSecret string) (string, error) {
	body, _ := json.Marshal(map[string]string{"app_id": appID, "app_secret": appSecret})
	req, err := http.NewRequest("POST",
		feishuBase(provider, domain)+"/open-apis/auth/v3/tenant_access_token/internal",
		bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := m.http.Do(req)
	if err != nil {
		return "", fmt.Errorf("请求飞书失败：%w", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	var out struct {
		Code   int    `json:"code"`
		Msg    string `json:"msg"`
		Token  string `json:"tenant_access_token"`
		Expire int    `json:"expire"`
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return "", fmt.Errorf("解析飞书响应失败：%w", err)
	}
	if out.Code != 0 || out.Token == "" {
		return "", fmt.Errorf("飞书鉴权失败（%d）：%s", out.Code, out.Msg)
	}
	return out.Token, nil
}

// feishuCall performs an authenticated call.
func (m *Manager) feishuCall(provider Provider, method, path string, body any) (map[string]any, error) {
	m.mu.Lock()
	f, err := m.load()
	account, ok := f.Providers[string(provider)]
	m.mu.Unlock()
	if err != nil || !ok {
		return nil, fmt.Errorf("%s未连接：先在通讯页填写 App ID / Secret", provider.Label())
	}
	secret, hasSecret := readSecret(provider, account.AppID)
	if !hasSecret {
		return nil, fmt.Errorf("%s 的凭据不在本机", provider.Label())
	}
	token, err := m.feishuToken(provider, account.Domain, account.AppID, secret)
	if err != nil {
		return nil, err
	}
	var reader io.Reader
	if body != nil {
		raw, _ := json.Marshal(body)
		reader = bytes.NewReader(raw)
	}
	req, err := http.NewRequest(method, feishuBase(provider, account.Domain)+path, reader)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	resp, err := m.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("请求飞书失败：%w", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("解析飞书响应失败：%w", err)
	}
	if code, _ := out["code"].(float64); code != 0 {
		msg, _ := out["msg"].(string)
		return nil, fmt.Errorf("飞书接口失败（%.0f）：%s", code, msg)
	}
	return out, nil
}

func (m *Manager) feishuChats(provider Provider) (map[string]any, error) {
	out, err := m.feishuCall(provider, "GET", "/open-apis/im/v1/chats?page_size=50", nil)
	if err != nil {
		return nil, err
	}
	chats := []Chat{}
	data, _ := out["data"].(map[string]any)
	items, _ := data["items"].([]any)
	for _, raw := range items {
		item, _ := raw.(map[string]any)
		chatID, _ := item["chat_id"].(string)
		if chatID == "" {
			continue
		}
		name, _ := item["name"].(string)
		desc, _ := item["description"].(string)
		mode, _ := item["chat_mode"].(string)
		typ, _ := item["chat_type"].(string)
		external, _ := item["external"].(bool)
		chats = append(chats, Chat{
			ChatID: chatID, Name: name, Description: desc,
			ChatMode: mode, ChatType: typ, External: external,
		})
	}
	hasMore, _ := data["has_more"].(bool)
	return map[string]any{"chats": chats, "has_more": hasMore}, nil
}

func (m *Manager) feishuMessages(provider Provider, chatID string) (map[string]any, error) {
	out, err := m.feishuCall(provider, "GET",
		"/open-apis/im/v1/messages?container_id_type=chat&container_id="+chatID+"&page_size=50&sort_type=ByCreateTimeDesc", nil)
	if err != nil {
		return nil, err
	}
	data, _ := out["data"].(map[string]any)
	items, _ := data["items"].([]any)
	messages := []Message{}
	for _, raw := range items {
		item, _ := raw.(map[string]any)
		if msg, ok := normalizeFeishuMessage(item, chatID); ok {
			messages = append(messages, msg)
		}
	}
	// Newest first from the API; the UI reads oldest → newest.
	sort.SliceStable(messages, func(i, j int) bool { return messages[i].CreatedAt < messages[j].CreatedAt })
	hasMore, _ := data["has_more"].(bool)
	return map[string]any{"messages": messages, "has_more": hasMore}, nil
}

func normalizeFeishuMessage(item map[string]any, chatID string) (Message, bool) {
	messageID, _ := item["message_id"].(string)
	if messageID == "" {
		return Message{}, false
	}
	msgType, _ := item["msg_type"].(string)
	body, _ := item["body"].(map[string]any)
	content, _ := body["content"].(string)
	text := ""
	switch msgType {
	case "text":
		var parsed map[string]any
		if json.Unmarshal([]byte(content), &parsed) == nil {
			text, _ = parsed["text"].(string)
		}
	default:
		text = "[" + msgType + "]"
	}
	sender, _ := item["sender"].(map[string]any)
	senderID, _ := sender["id"].(string)
	senderType, _ := sender["sender_type"].(string)
	created, _ := item["create_time"].(string)
	var createdAt int64
	if created != "" {
		var ms int64
		fmt.Sscanf(created, "%d", &ms)
		createdAt = ms
	}
	return Message{
		MessageID: messageID, ChatID: chatID, Sender: senderID,
		SenderType: senderType, Outgoing: senderType == "app",
		MsgType: msgType, Text: text, CreatedAt: createdAt,
	}, true
}

func (m *Manager) feishuSend(provider Provider, chatID, text string) (map[string]any, error) {
	content, _ := json.Marshal(map[string]string{"text": text})
	out, err := m.feishuCall(provider, "POST", "/open-apis/im/v1/messages?receive_id_type=chat_id", map[string]any{
		"receive_id": chatID, "msg_type": "text", "content": string(content),
	})
	if err != nil {
		return nil, err
	}
	data, _ := out["data"].(map[string]any)
	messageID, _ := data["message_id"].(string)
	return map[string]any{"message_id": messageID, "chat_id": chatID}, nil
}

// ---------------------------------------------------------------------------
// Telegram Bot API
// ---------------------------------------------------------------------------

func (m *Manager) telegramCall(token, method string, body any) (map[string]any, error) {
	var reader io.Reader
	if body != nil {
		raw, _ := json.Marshal(body)
		reader = bytes.NewReader(raw)
	}
	req, err := http.NewRequest("POST", "https://api.telegram.org/bot"+token+"/"+method, reader)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := m.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("请求 Telegram 失败：%w", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("解析 Telegram 响应失败：%w", err)
	}
	if ok, _ := out["ok"].(bool); !ok {
		desc, _ := out["description"].(string)
		return nil, fmt.Errorf("Telegram 接口失败：%s", desc)
	}
	return out, nil
}

func (m *Manager) telegramGetMe(token string) (string, error) {
	out, err := m.telegramCall(token, "getMe", nil)
	if err != nil {
		return "", err
	}
	result, _ := out["result"].(map[string]any)
	username, _ := result["username"].(string)
	return username, nil
}

func (m *Manager) telegramSend(chatID, text string) (map[string]any, error) {
	m.mu.Lock()
	f, err := m.load()
	account, ok := f.Providers[string(Telegram)]
	m.mu.Unlock()
	if err != nil || !ok {
		return nil, fmt.Errorf("Telegram 未连接：先在通讯页填写 Bot Token")
	}
	token, hasSecret := readSecret(Telegram, account.AppID)
	if !hasSecret {
		return nil, fmt.Errorf("Telegram 的凭据不在本机")
	}
	out, err := m.telegramCall(token, "sendMessage", map[string]any{
		"chat_id": chatID, "text": text,
	})
	if err != nil {
		return nil, err
	}
	result, _ := out["result"].(map[string]any)
	messageID, _ := result["message_id"].(float64)
	return map[string]any{"message_id": fmt.Sprintf("%.0f", messageID), "chat_id": chatID}, nil
}

// ---------------------------------------------------------------------------
// Slack Web API (auth.test / chat.postMessage)
// ---------------------------------------------------------------------------

func (m *Manager) slackWebAPI(token, method string, body any) (map[string]any, error) {
	raw, _ := json.Marshal(body)
	req, err := http.NewRequest("POST", "https://slack.com/api/"+method, bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	resp, err := m.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("请求 Slack 失败：%w", err)
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(resp.Body)
	var out map[string]any
	if err := json.Unmarshal(data, &out); err != nil {
		return nil, fmt.Errorf("解析 Slack 响应失败：%w", err)
	}
	if ok, _ := out["ok"].(bool); !ok {
		errMsg, _ := out["error"].(string)
		return nil, fmt.Errorf("Slack 接口失败：%s", errMsg)
	}
	return out, nil
}

func (m *Manager) slackAuthTest(botToken string) (string, error) {
	out, err := m.slackWebAPI(botToken, "auth.test", map[string]any{})
	if err != nil {
		return "", err
	}
	team, _ := out["team_id"].(string)
	if strings.TrimSpace(team) == "" {
		return "", fmt.Errorf("Slack auth.test 响应缺少 team_id")
	}
	return team, nil
}

func (m *Manager) slackSend(chatID, text string) (map[string]any, error) {
	m.mu.Lock()
	f, err := m.load()
	account, ok := f.Providers[string(Slack)]
	m.mu.Unlock()
	if err != nil || !ok {
		return nil, fmt.Errorf("Slack 未连接：先在通讯页填写两个 token")
	}
	blob, hasSecret := readSecret(Slack, account.AppID)
	if !hasSecret {
		return nil, fmt.Errorf("Slack 凭据不在 Keychain 中，请重新连接")
	}
	var tokens struct {
		Bot string `json:"bot"`
	}
	if json.Unmarshal([]byte(blob), &tokens) != nil || tokens.Bot == "" {
		return nil, fmt.Errorf("Slack 凭据缓存不合法，请重新连接")
	}
	out, err := m.slackWebAPI(tokens.Bot, "chat.postMessage", map[string]any{
		"channel": chatID, "text": text,
	})
	if err != nil {
		return nil, err
	}
	ts, _ := out["ts"].(string)
	return map[string]any{"message_id": ts, "chat_id": chatID}, nil
}

// ---------------------------------------------------------------------------
// DingTalk OpenAPI (access token + robot send)
// ---------------------------------------------------------------------------

func (m *Manager) dingtalkToken(appKey, appSecret string) (string, error) {
	body, _ := json.Marshal(map[string]string{"appKey": appKey, "appSecret": appSecret})
	req, err := http.NewRequest("POST", "https://api.dingtalk.com/v1.0/oauth2/accessToken", bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := m.http.Do(req)
	if err != nil {
		return "", fmt.Errorf("钉钉授权请求失败：%w", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	var out struct {
		AccessToken string `json:"accessToken"`
		ExpireIn    int    `json:"expireIn"`
	}
	if err := json.Unmarshal(raw, &out); err != nil {
		return "", fmt.Errorf("解析钉钉授权响应失败：%w", err)
	}
	if out.AccessToken == "" {
		return "", fmt.Errorf("钉钉授权响应缺少 accessToken")
	}
	return out.AccessToken, nil
}

// ---------------------------------------------------------------------------
// WeChat QR login (scan endpoints)
// ---------------------------------------------------------------------------

// ScanStart begins a QR login for WeChat (the only scan provider here).
func (m *Manager) ScanStart(provider Provider) (Phase, error) {
	if provider != WeChat {
		return Phase{}, fmt.Errorf("%s 不支持扫码连接（用手填凭据）", provider.Label())
	}
	phase, err := m.wechat.StartScan()
	if err != nil {
		return Phase{}, err
	}
	// The QR session persists the token into the keychain once confirmed; poll
	// it from a goroutine so the settings page sees "connected" appear.
	go m.awaitWechatLogin()
	return phase, nil
}

// Phase is the scan phase shape the contract returns.
type Phase = wechat.Phase

// ScanPhase reports the current QR phase.
func (m *Manager) ScanPhase(provider Provider) Phase {
	if provider != WeChat {
		return Phase{Kind: "failed", Message: provider.Label() + " 不支持扫码连接"}
	}
	return m.wechat.Phase()
}

// ScanVerify submits the WeChat verify code.
func (m *Manager) ScanVerify(provider Provider, code string) error {
	if provider != WeChat {
		return fmt.Errorf("%s 不支持扫码连接", provider.Label())
	}
	return m.wechat.VerifyCode(code)
}

// ScanCancel aborts a QR login.
func (m *Manager) ScanCancel(provider Provider) {
	if provider == WeChat {
		m.wechat.CancelScan()
	}
}

// awaitWechatLogin watches the QR phase and persists the connection when it
// flips to connected (the token lives only in memory until then).
func (m *Manager) awaitWechatLogin() {
	for {
		phase := m.wechat.Phase()
		switch phase.Kind {
		case "connected":
			// The client exposes its token through the session; persist it.
			token, appID, baseURL := m.wechat.Credentials()
			if token != "" && appID != "" {
				if err := writeSecret(WeChat, appID, token); err == nil {
					m.mu.Lock()
					f, _ := m.load()
					if f.Providers == nil {
						f.Providers = map[string]Account{}
					}
					f.Providers[string(WeChat)] = Account{
						AppID: appID, BaseURL: baseURL, AddedAt: time.Now().UnixMilli(),
					}
					_ = m.save(f)
					m.mu.Unlock()
				}
			}
			return
		case "failed":
			return
		}
		time.Sleep(time.Second)
	}
}

// dingtalkSend posts a robot message; the cached conversation supplies whether
// it is a group (openConversationId) or a single chat (sender staff id).
func (m *Manager) dingtalkSend(chatID, text string) (map[string]any, error) {
	c := m.cache(DingTalk)
	c.mu.Lock()
	kind := ""
	for _, chat := range c.chats {
		if chat.ChatID == chatID {
			kind = chat.ChatType
			break
		}
	}
	c.mu.Unlock()
	if kind == "" {
		return nil, fmt.Errorf("钉钉会话不存在：机器人收不到消息前没有会话（先给它发一条消息）")
	}
	m.mu.Lock()
	f, err := m.load()
	account, ok := f.Providers[string(DingTalk)]
	m.mu.Unlock()
	if err != nil || !ok {
		return nil, fmt.Errorf("钉钉未连接：先在通讯页完成扫码或填写 AppKey / Secret")
	}
	secret, hasSecret := readSecret(DingTalk, account.AppID)
	if !hasSecret {
		return nil, fmt.Errorf("钉钉凭据不在 Keychain 中，请重新连接")
	}
	token, err := m.dingtalkToken(account.AppID, secret)
	if err != nil {
		return nil, err
	}
	msgParam, _ := json.Marshal(map[string]string{"content": text})
	path := "/v1.0/robot/oToMessages/batchSend"
	body := map[string]any{
		"robotCode": account.AppID, "userIds": []string{chatID},
		"msgKey": "sampleText", "msgParam": string(msgParam),
	}
	if kind == "group" {
		path = "/v1.0/robot/groupMessages/send"
		body = map[string]any{
			"robotCode": account.AppID, "openConversationId": chatID,
			"msgKey": "sampleText", "msgParam": string(msgParam),
		}
	}
	raw, _ := json.Marshal(body)
	req, _ := http.NewRequest("POST", "https://api.dingtalk.com"+path, bytesReader(raw))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("x-acs-dingtalk-access-token", token)
	resp, err := m.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("钉钉发送失败：%w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("钉钉发送失败（HTTP %d）", resp.StatusCode)
	}
	return map[string]any{"message_id": nil, "chat_id": chatID}, nil
}
