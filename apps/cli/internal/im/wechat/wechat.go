// Package wechat speaks the WeChat ClawBot iLink protocol: QR login, getupdates
// long polling, sendmessage. It is the official plugin channel (BOT_TYPE=3);
// no unofficial bridge is used.
package wechat

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

const (
	DefaultBaseURL  = "https://ilinkai.weixin.qq.com"
	botType         = "3"
	qrPath          = "/ilink/bot/get_bot_qrcode"
	qrStatusPath    = "/ilink/bot/get_qrcode_status"
	getUpdatesPath  = "/ilink/bot/getupdates"
	sendMessagePath = "/ilink/bot/sendmessage"
	notifyStartPath = "/ilink/bot/msg/notifystart"

	channelVersion = "2.4.10"
	clientVersion  = (2 << 16) | (4 << 8) | 10
	botAgent       = "OpenClaw"

	longPollTimeoutSecs = 40
	apiTimeoutSecs      = 15

	itemText  = 1
	itemImage = 2
	itemVoice = 3
	itemFile  = 4
	itemVideo = 5

	msgTypeUser = 1
	staleToken  = -14
)

// Phase is the QR login phase.
type Phase struct {
	Kind     string `json:"phase"`
	QRURL    string `json:"qr_url,omitempty"`
	ExpireIn int64  `json:"expire_in_secs,omitempty"`
	Message  string `json:"message,omitempty"`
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

// Session is one live WeChat connection.
type Session struct {
	mu       sync.Mutex
	BaseURL  string
	Token    string
	AppID    string
	phase    Phase
	verify   chan string
	cancel   chan struct{}
	chats    []Chat
	messages map[string][]Message
	seen     map[string]bool
	context  map[string]string // chat_id → context_token
	syncBuf  string
	stopOnce sync.Once
	done     chan struct{}
}

// Client owns the HTTP client and the session.
type Client struct {
	http    *http.Client
	dataDir string
	mu      sync.Mutex
	session *Session
	// OnInbound is called for each new inbound user message.
	OnInbound func(chatID, text string)
}

// New builds a client rooted at a data directory.
func New(dataDir string) *Client {
	return &Client{
		http:    &http.Client{Timeout: apiTimeoutSecs * time.Second},
		dataDir: dataDir,
	}
}

func (c *Client) syncBufPath(appID string) string {
	return filepath.Join(c.dataDir, "wechat-"+appID+".syncbuf")
}

func (c *Client) loadSyncBuf(appID string) string {
	data, _ := os.ReadFile(c.syncBufPath(appID))
	return string(data)
}

func (c *Client) saveSyncBuf(appID, buf string) {
	_ = os.WriteFile(c.syncBufPath(appID), []byte(buf), 0o600)
}

func randomUIN() string {
	var buf [4]byte
	_, _ = rand.Read(buf[:])
	n := binary.BigEndian.Uint32(buf[:])
	return base64.StdEncoding.EncodeToString([]byte(fmt.Sprintf("%d", n)))
}

func clientID() string {
	var buf [8]byte
	_, _ = rand.Read(buf[:])
	return "pally-wechat-" + base64.RawURLEncoding.EncodeToString(buf[:])
}

func baseInfo() map[string]any {
	return map[string]any{"channel_version": channelVersion, "bot_agent": botAgent}
}

// apiPost performs an iLink POST.
func (c *Client) apiPost(base, path, token string, body any, timeout time.Duration) (map[string]any, error) {
	raw, _ := json.Marshal(body)
	req, err := http.NewRequest("POST", base+path, bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("AuthorizationType", "ilink_bot_token")
	req.Header.Set("X-WECHAT-UIN", randomUIN())
	req.Header.Set("iLink-App-Id", "bot")
	req.Header.Set("iLink-App-ClientVersion", fmt.Sprintf("%d", clientVersion))
	if strings.TrimSpace(token) != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	client := &http.Client{Timeout: timeout}
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("微信 iLink 请求失败（%s）：%w", path, err)
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(resp.Body)
	var out map[string]any
	if err := json.Unmarshal(data, &out); err != nil {
		return nil, fmt.Errorf("微信 iLink 返回了非 JSON 响应（HTTP %d）：%w", resp.StatusCode, err)
	}
	if resp.StatusCode >= 400 {
		msg, _ := out["errmsg"].(string)
		return nil, fmt.Errorf("微信 iLink 请求失败（HTTP %d）：%s", resp.StatusCode, msg)
	}
	return out, nil
}

// ---------------------------------------------------------------------------
// QR login
// ---------------------------------------------------------------------------

// StartScan begins a QR login; it returns immediately and the phase is polled.
func (c *Client) StartScan() (Phase, error) {
	c.mu.Lock()
	if c.session != nil {
		c.mu.Unlock()
		return Phase{}, fmt.Errorf("微信已连接：先断开再换")
	}
	c.session = &Session{
		verify:   make(chan string, 1),
		cancel:   make(chan struct{}),
		messages: map[string][]Message{},
		seen:     map[string]bool{},
		context:  map[string]string{},
		done:     make(chan struct{}),
		phase:    Phase{Kind: "starting"},
	}
	s := c.session
	c.mu.Unlock()
	go c.runLogin(s)
	return s.currentPhase(), nil
}

func (s *Session) currentPhase() Phase {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.phase
}

func (s *Session) setPhase(p Phase) {
	s.mu.Lock()
	s.phase = p
	s.mu.Unlock()
}

// Phase reports the current login phase.
func (c *Client) Phase() Phase {
	c.mu.Lock()
	s := c.session
	c.mu.Unlock()
	if s == nil {
		return Phase{Kind: "starting"}
	}
	return s.currentPhase()
}

// VerifyCode submits the number shown in WeChat (need_verifycode phase).
func (c *Client) VerifyCode(code string) error {
	c.mu.Lock()
	s := c.session
	c.mu.Unlock()
	if s == nil {
		return fmt.Errorf("没有进行中的扫码")
	}
	select {
	case s.verify <- strings.TrimSpace(code):
	default:
	}
	return nil
}

// CancelScan aborts a QR login.
func (c *Client) CancelScan() {
	c.mu.Lock()
	s := c.session
	c.session = nil
	c.mu.Unlock()
	if s != nil {
		s.stopOnce.Do(func() { close(s.cancel) })
	}
}

func (c *Client) refreshQR(s *Session) (string, error) {
	out, err := c.apiPost(DefaultBaseURL, qrPath+"?bot_type="+botType, "",
		map[string]any{"local_token_list": []any{}}, apiTimeoutSecs*time.Second)
	if err != nil {
		return "", err
	}
	qrcode, _ := out["qrcode"].(string)
	qrURL, _ := out["qrcode_img_content"].(string)
	if qrcode == "" {
		return "", fmt.Errorf("微信登录响应缺少 qrcode")
	}
	if qrURL == "" {
		return "", fmt.Errorf("微信登录响应缺少 qrcode_img_content")
	}
	s.setPhase(Phase{Kind: "qr_ready", QRURL: qrURL, ExpireIn: 300})
	return qrcode, nil
}

func (c *Client) runLogin(s *Session) {
	defer close(s.done)
	base := DefaultBaseURL
	qrcode, err := c.refreshQR(s)
	if err != nil {
		s.setPhase(Phase{Kind: "failed", Message: err.Error()})
		return
	}
	deadline := time.Now().Add(300 * time.Second)
	pendingVerify := ""
	refreshes := 0
	for {
		select {
		case <-s.cancel:
			return
		default:
		}
		if time.Now().After(deadline) {
			s.setPhase(Phase{Kind: "failed", Message: "登录超时，请重新发起"})
			return
		}
		select {
		case code := <-s.verify:
			pendingVerify = code
		default:
		}
		statusURL := base + qrStatusPath + "?qrcode=" + url.QueryEscape(qrcode)
		if pendingVerify != "" {
			statusURL += "&verify_code=" + url.QueryEscape(pendingVerify)
		}
		req, _ := http.NewRequest("GET", statusURL, nil)
		req.Header.Set("iLink-App-Id", "bot")
		req.Header.Set("iLink-App-ClientVersion", fmt.Sprintf("%d", clientVersion))
		resp, err := (&http.Client{Timeout: longPollTimeoutSecs * time.Second}).Do(req)
		if err != nil {
			time.Sleep(time.Second)
			continue
		}
		data, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		var out map[string]any
		if json.Unmarshal(data, &out) != nil {
			time.Sleep(time.Second)
			continue
		}
		switch status, _ := out["status"].(string); status {
		case "wait", "scaned", "":
		case "need_verifycode":
			s.setPhase(Phase{Kind: "need_verifycode", QRURL: s.currentPhase().QRURL})
		case "expired", "verify_code_blocked":
			if status == "verify_code_blocked" {
				pendingVerify = ""
			}
			refreshes++
			if refreshes > 3 {
				s.setPhase(Phase{Kind: "failed", Message: "二维码多次失效，连接流程已停止"})
				return
			}
			qrcode, err = c.refreshQR(s)
			if err != nil {
				s.setPhase(Phase{Kind: "failed", Message: err.Error()})
				return
			}
		case "binded_redirect":
			s.setPhase(Phase{Kind: "failed", Message: "这个微信已绑定到其他助手的机器人：先在手机微信里解绑再回来扫码"})
			return
		case "scaned_but_redirect":
			if host, _ := out["redirect_host"].(string); host != "" {
				base = "https://" + host
			}
		case "confirmed":
			token, _ := out["bot_token"].(string)
			botID, _ := out["ilink_bot_id"].(string)
			if token == "" || botID == "" {
				s.setPhase(Phase{Kind: "failed", Message: "微信登录响应缺少 bot_token / ilink_bot_id"})
				return
			}
			s.mu.Lock()
			s.Token = token
			s.AppID = botID
			s.BaseURL = DefaultBaseURL
			if baseURL, _ := out["baseurl"].(string); baseURL != "" {
				s.BaseURL = baseURL
			}
			s.syncBuf = c.loadSyncBuf(botID)
			s.mu.Unlock()
			s.setPhase(Phase{Kind: "connected"})
			go c.monitor(s)
			return
		}
	}
}

// ---------------------------------------------------------------------------
// Long-polling monitor
// ---------------------------------------------------------------------------

func (c *Client) monitor(s *Session) {
	base := s.BaseURL
	token := s.Token
	appID := s.AppID
	_, _ = c.apiPost(base, notifyStartPath, token,
		map[string]any{"base_info": baseInfo()}, apiTimeoutSecs*time.Second)
	pollTimeout := longPollTimeoutSecs
	failures := 0
	for {
		select {
		case <-s.cancel:
			return
		default:
		}
		s.mu.Lock()
		buf := s.syncBuf
		s.mu.Unlock()
		out, err := c.apiPost(base, getUpdatesPath, token, map[string]any{
			"get_updates_buf": buf,
			"base_info":       baseInfo(),
		}, time.Duration(pollTimeout+5)*time.Second)
		if err != nil {
			failures++
			delay := 2
			if failures >= 3 {
				failures = 0
				delay = 30
			}
			time.Sleep(time.Duration(delay) * time.Second)
			continue
		}
		ret, _ := out["ret"].(float64)
		errcode, _ := out["errcode"].(float64)
		if int64(ret) != 0 || int64(errcode) != 0 {
			if int64(ret) == staleToken || int64(errcode) == staleToken {
				time.Sleep(60 * time.Second)
				continue
			}
			failures++
			delay := 2
			if failures >= 3 {
				failures = 0
				delay = 30
			}
			time.Sleep(time.Duration(delay) * time.Second)
			continue
		}
		failures = 0
		if ms, ok := out["longpolling_timeout_ms"].(float64); ok && ms > 0 && ms <= 60000 {
			pollTimeout = int(ms / 1000)
		}
		if next, _ := out["get_updates_buf"].(string); next != "" && next != buf {
			c.saveSyncBuf(appID, next)
			s.mu.Lock()
			s.syncBuf = next
			s.mu.Unlock()
		}
		if list, ok := out["msgs"].([]any); ok {
			for _, raw := range list {
				full, _ := raw.(map[string]any)
				if msg, ok := c.cacheMessage(s, full); ok && c.OnInbound != nil {
					c.OnInbound(msg.ChatID, msg.Text)
				}
			}
		}
	}
}

func (c *Client) cacheMessage(s *Session, full map[string]any) (Message, bool) {
	if int64Of(full["message_type"]) != msgTypeUser {
		return Message{}, false
	}
	fromUser, _ := full["from_user_id"].(string)
	if fromUser == "" {
		return Message{}, false
	}
	msgID := messageID(full)
	msgType, text := bodyFromItems(full["item_list"])
	if msgType == "unknown" {
		return Message{}, false
	}
	if token, _ := full["context_token"].(string); token != "" {
		s.mu.Lock()
		s.context[fromUser] = token
		s.mu.Unlock()
	}
	msg := Message{
		MessageID: msgID, ChatID: fromUser, Sender: "微信用户",
		SenderType: "user", MsgType: msgType, Text: text,
		CreatedAt: int64Of(full["create_time_ms"]),
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if msgID != "" && s.seen[msgID] {
		return Message{}, false
	}
	s.seen[msgID] = true
	list := s.messages[fromUser]
	list = append(list, msg)
	if len(list) > 50 {
		list = list[len(list)-50:]
	}
	s.messages[fromUser] = list
	// LRU: the most recent conversation first.
	for i, chat := range s.chats {
		if chat.ChatID == fromUser {
			s.chats = append(s.chats[:i], s.chats[i+1:]...)
			break
		}
	}
	s.chats = append([]Chat{{
		ChatID: fromUser, Name: "微信用户", ChatType: "single", Cached: true,
	}}, s.chats...)
	if len(s.chats) > 20 {
		s.chats = s.chats[:20]
	}
	return msg, true
}

func int64Of(v any) int64 {
	if n, ok := v.(float64); ok {
		return int64(n)
	}
	return 0
}

func messageID(value map[string]any) string {
	if n, ok := value["message_id"].(float64); ok {
		return fmt.Sprintf("%.0f", n)
	}
	if s, ok := value["message_id"].(string); ok {
		return s
	}
	return ""
}

func bodyFromItems(items any) (string, string) {
	list, _ := items.([]any)
	for _, raw := range list {
		item, _ := raw.(map[string]any)
		switch int64Of(item["type"]) {
		case itemText:
			if textItem, ok := item["text_item"].(map[string]any); ok {
				if text, _ := textItem["text"].(string); text != "" {
					return "text", text
				}
			}
		case itemVoice:
			if voice, ok := item["voice_item"].(map[string]any); ok {
				if text, _ := voice["text"].(string); text != "" {
					return "voice", text
				}
			}
			return "voice", "[语音]"
		case itemImage:
			return "image", "[图片]"
		case itemFile:
			return "file", "[文件]"
		case itemVideo:
			return "video", "[视频]"
		}
	}
	return "unknown", ""
}

// Credentials reports the live connection's token and id ("" when not
// connected). The token is persisted by the caller; it never leaves the keychain.
func (c *Client) Credentials() (token, appID, baseURL string) {
	c.mu.Lock()
	s := c.session
	c.mu.Unlock()
	if s == nil {
		return "", "", ""
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.Token, s.AppID, s.BaseURL
}

// Chats lists cached conversations.
func (c *Client) Chats() []Chat {
	c.mu.Lock()
	s := c.session
	c.mu.Unlock()
	if s == nil {
		return []Chat{}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]Chat{}, s.chats...)
}

// Messages lists a conversation's cached messages.
func (c *Client) Messages(chatID string) []Message {
	c.mu.Lock()
	s := c.session
	c.mu.Unlock()
	if s == nil {
		return []Message{}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]Message{}, s.messages[chatID]...)
}

// Send posts a text message.
func (c *Client) Send(chatID, text string) (map[string]any, error) {
	c.mu.Lock()
	s := c.session
	c.mu.Unlock()
	if s == nil {
		return nil, fmt.Errorf("微信未连接：先在通讯页扫码连接")
	}
	s.mu.Lock()
	base, token, contextToken := s.BaseURL, s.Token, s.context[chatID]
	s.mu.Unlock()
	req := map[string]any{
		"msg": map[string]any{
			"from_user_id": "", "to_user_id": chatID, "client_id": clientID(),
			"message_type": 2, "message_state": 2,
			"item_list":     []any{map[string]any{"type": itemText, "text_item": map[string]any{"text": text}}},
			"context_token": contextToken,
		},
		"base_info": baseInfo(),
	}
	out, err := c.apiPost(base, sendMessagePath, token, req, apiTimeoutSecs*time.Second)
	if err != nil {
		return nil, err
	}
	if ret := int64Of(out["ret"]); ret != 0 {
		errmsg, _ := out["errmsg"].(string)
		return nil, fmt.Errorf("微信发送失败（ret %d）：%s", ret, errmsg)
	}
	messageID := ""
	if n, ok := out["message_id"].(float64); ok {
		messageID = fmt.Sprintf("%.0f", n)
	}
	return map[string]any{"message_id": messageID, "chat_id": chatID}, nil
}
