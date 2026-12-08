// Package wechat speaks the WeChat ClawBot iLink protocol through the
// go-sdk/weclawbot SDK: QR login, getUpdates long polling, sendmessage.
// Pally keeps its own phase state, message cache and keychain hand-off.
package wechat

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/go-sdk/weclawbot"
)

const (
	channelVersion = "2.4.10"
	botAgent       = "OpenClaw"

	longPollTimeoutSecs = 40
	apiTimeoutSecs      = 15

	itemText  = 1
	itemImage = 2
	itemVoice = 3
	itemFile  = 4
	itemVideo = 5

	msgTypeUser = 1

	maxQRRefresh = 3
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
	context  map[string]string
	syncBuf  string
	sdk      *weclawbot.Client
	stopOnce sync.Once
	done     chan struct{}
}

// Client owns the SDK client and the session.
type Client struct {
	sdk     *weclawbot.Client
	dataDir string
	mu      sync.Mutex
	session *Session
	// OnInbound is called for each new inbound user message.
	OnInbound func(chatID, text string)
}

// New builds a client rooted at a data directory.
func New(dataDir string) *Client {
	return &Client{
		sdk: weclawbot.New(
			weclawbot.WithChannelVersion(channelVersion),
			weclawbot.WithBotAgent(botAgent),
			weclawbot.WithTimeout(apiTimeoutSecs*time.Second),
			weclawbot.WithLongPollTimeout(longPollTimeoutSecs*time.Second),
		),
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

func sessionContext(s *Session) (context.Context, context.CancelFunc) {
	ctx, cancel := context.WithCancel(context.Background())
	go func() {
		select {
		case <-s.cancel:
			cancel()
		case <-ctx.Done():
		}
	}()
	return ctx, cancel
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

func (c *Client) runLogin(s *Session) {
	defer close(s.done)
	ctx, cancel := sessionContext(s)
	defer cancel()

	qr, err := c.sdk.GetQRCode(ctx, weclawbot.GetQRCodeRequest{})
	if err != nil {
		if ctx.Err() == nil {
			s.setPhase(Phase{Kind: "failed", Message: err.Error()})
		}
		return
	}
	s.setPhase(Phase{Kind: "qr_ready", QRURL: qr.QRCodeImageContent, ExpireIn: 300})

	base := ""
	pendingVerify := ""
	refreshes := 0
	for {
		select {
		case <-s.cancel:
			return
		case code := <-s.verify:
			pendingVerify = code
		default:
		}

		status, err := c.sdk.GetQRCodeStatus(ctx, weclawbot.GetQRCodeStatusRequest{
			QRCode:     qr.QRCode,
			VerifyCode: pendingVerify,
			BaseURL:    base,
		})
		if err != nil {
			if ctx.Err() != nil {
				return
			}
			select {
			case <-s.cancel:
				return
			case <-time.After(time.Second):
			}
			continue
		}

		switch status.Status {
		case weclawbot.QRCodeStatusWait, weclawbot.QRCodeStatusScanned:
		case weclawbot.QRCodeStatusNeedVerifyCode:
			s.setPhase(Phase{Kind: "need_verifycode", QRURL: s.currentPhase().QRURL})
		case weclawbot.QRCodeStatusExpired, weclawbot.QRCodeStatusVerifyCodeBlocked:
			if status.Status == weclawbot.QRCodeStatusVerifyCodeBlocked {
				pendingVerify = ""
			}
			refreshes++
			if refreshes > maxQRRefresh {
				s.setPhase(Phase{Kind: "failed", Message: "二维码多次失效，连接流程已停止"})
				return
			}
			qr, err = c.sdk.GetQRCode(ctx, weclawbot.GetQRCodeRequest{})
			if err != nil {
				if ctx.Err() == nil {
					s.setPhase(Phase{Kind: "failed", Message: err.Error()})
				}
				return
			}
			s.setPhase(Phase{Kind: "qr_ready", QRURL: qr.QRCodeImageContent, ExpireIn: 300})
		case weclawbot.QRCodeStatusBoundRedirect:
			s.setPhase(Phase{Kind: "failed", Message: "这个微信已绑定到其他助手的机器人：先在手机微信里解绑再回来扫码"})
			return
		case weclawbot.QRCodeStatusScannedRedirect:
			if next, err := status.RedirectBaseURL(); err == nil {
				base = next
			}
		case weclawbot.QRCodeStatusConfirmed:
			s.mu.Lock()
			s.Token = status.BotToken
			s.AppID = status.BotID
			s.BaseURL = status.BaseURL
			if s.BaseURL == "" {
				s.BaseURL = weclawbotDefaultBaseURL
			}
			s.sdk = weclawbot.New(
				weclawbot.WithToken(s.Token),
				weclawbot.WithBaseURL(s.BaseURL),
				weclawbot.WithChannelVersion(channelVersion),
				weclawbot.WithBotAgent(botAgent),
				weclawbot.WithTimeout(apiTimeoutSecs*time.Second),
				weclawbot.WithLongPollTimeout(longPollTimeoutSecs*time.Second),
			)
			s.syncBuf = c.loadSyncBuf(s.AppID)
			s.mu.Unlock()
			s.setPhase(Phase{Kind: "connected"})
			go c.monitor(s)
			return
		}
	}
}

const weclawbotDefaultBaseURL = "https://ilinkai.weixin.qq.com"

// ---------------------------------------------------------------------------
// Long-polling monitor
// ---------------------------------------------------------------------------

func (c *Client) monitor(s *Session) {
	ctx, cancel := sessionContext(s)
	defer cancel()

	s.mu.Lock()
	api := s.sdk
	buf := s.syncBuf
	s.mu.Unlock()
	var timeout time.Duration

	for {
		if ctx.Err() != nil {
			return
		}
		updates, err := api.GetUpdates(ctx, weclawbot.GetUpdatesRequest{Cursor: buf, Timeout: timeout})
		if err != nil {
			if ctx.Err() != nil {
				return
			}
			select {
			case <-ctx.Done():
				return
			case <-time.After(2 * time.Second):
			}
			continue
		}
		if next := updates.NextCursor(buf); next != buf {
			buf = next
			c.saveSyncBuf(s.AppID, buf)
			s.mu.Lock()
			s.syncBuf = buf
			s.mu.Unlock()
		}
		if next := updates.LongPollingTimeout(); next > 0 {
			timeout = next
		}
		for _, msg := range updates.Messages {
			full := sdkMessageMap(msg)
			if item, ok := c.cacheMessage(s, full); ok && c.OnInbound != nil {
				c.OnInbound(item.ChatID, item.Text)
			}
		}
	}
}

func sdkMessageMap(msg weclawbot.Message) map[string]any {
	items := make([]any, 0, len(msg.Items))
	for _, item := range msg.Items {
		entry := map[string]any{"type": float64(item.Type)}
		if item.Text != nil {
			entry["text_item"] = map[string]any{"text": item.Text.Text}
		}
		items = append(items, entry)
	}
	typeID := float64(0)
	if msg.Type == weclawbot.MessageTypeUser {
		typeID = msgTypeUser
	}
	return map[string]any{
		"message_type":   typeID,
		"from_user_id":   msg.FromUserID,
		"message_id":     string(msg.MessageID),
		"context_token":  msg.ContextToken,
		"item_list":      items,
		"create_time_ms": float64(msg.CreateTimeMS),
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

// Send posts a text message through the SDK.
func (c *Client) Send(chatID, text string) (map[string]any, error) {
	c.mu.Lock()
	s := c.session
	c.mu.Unlock()
	if s == nil {
		return nil, fmt.Errorf("微信未连接：先在通讯页扫码连接")
	}
	s.mu.Lock()
	api, contextToken := s.sdk, s.context[chatID]
	s.mu.Unlock()
	if api == nil {
		return nil, fmt.Errorf("微信未连接：先在通讯页扫码连接")
	}
	sent, err := api.SendText(context.Background(), weclawbot.SendTextRequest{
		ToUserID:     chatID,
		Text:         text,
		ContextToken: contextToken,
	})
	if err != nil {
		return nil, fmt.Errorf("微信发送失败：%w", err)
	}
	return map[string]any{"message_id": string(sent.MessageID), "chat_id": chatID}, nil
}
