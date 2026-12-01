package im

// Polling listeners: Feishu/Lark (chat + message REST) and Telegram (getUpdates
// long polling). A listener keeps the in-process cache fresh and, when the
// provider is bound to an assistant, hands each new p2p text to the auto-reply
// hook. Cursors persist so a restart continues instead of replaying history.

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"golang.org/x/sync/errgroup"
)

// StartListeners starts a poller per connected provider. It is idempotent: a
// provider already polling is left alone.
func (m *Manager) StartListeners(parent context.Context) {
	m.mu.Lock()
	if m.group != nil {
		m.mu.Unlock()
		return
	}
	base, cancel := context.WithCancel(parent)
	group, ctx := errgroup.WithContext(base)
	if m.listeners == nil {
		m.listeners = map[Provider]bool{}
	}
	m.ctx, m.cancel, m.group = ctx, cancel, group
	m.mu.Unlock()
	for _, provider := range []Provider{Feishu, Lark, Telegram} {
		m.mu.Lock()
		if m.listeners[provider] {
			m.mu.Unlock()
			continue
		}
		f, err := m.load()
		account, connected := f.Providers[string(provider)]
		m.mu.Unlock()
		if err != nil || !connected {
			continue
		}
		if _, hasSecret := readSecret(provider, account.AppID); !hasSecret {
			continue
		}
		m.mu.Lock()
		m.listeners[provider] = true
		m.mu.Unlock()
		switch provider {
		case Feishu, Lark:
			m.group.Go(func() error { m.feishuPollLoop(ctx, provider, account.AppID); return nil })
		case Telegram:
			m.group.Go(func() error { m.telegramPollLoop(ctx, account.AppID); return nil })
		}
	}
	// Slack uses Socket Mode (WSS), not polling.
	m.mu.Lock()
	needSlack := false
	if !m.slackPolling {
		if f, err := m.load(); err == nil {
			if _, ok := f.Providers[string(Slack)]; ok {
				m.slackPolling = true
				needSlack = true
			}
		}
	}
	m.mu.Unlock()
	if needSlack {
		m.group.Go(func() error { m.slackSocketLoop(ctx); return nil })
	}
	// DingTalk uses Stream Mode (WSS).
	m.mu.Lock()
	needDingtalk := false
	if !m.dingtalkPolling {
		if f, err := m.load(); err == nil {
			if _, ok := f.Providers[string(DingTalk)]; ok {
				m.dingtalkPolling = true
				needDingtalk = true
			}
		}
	}
	m.mu.Unlock()
	if needDingtalk {
		m.group.Go(func() error { m.dingtalkStreamLoop(ctx); return nil })
	}
}

func waitContext(ctx context.Context, d time.Duration) bool {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}

func (m *Manager) cursorPath(provider Provider, appID string) string {
	return filepath.Join(m.dataDir(), fmt.Sprintf("im-%s-%s.syncbuf", provider, appID))
}

func (m *Manager) loadCursors(provider Provider, appID string) map[string]int64 {
	out := map[string]int64{}
	data, err := os.ReadFile(m.cursorPath(provider, appID))
	if err != nil {
		return out
	}
	_ = json.Unmarshal(data, &out)
	return out
}

func (m *Manager) saveCursors(provider Provider, appID string, cursors map[string]int64) {
	data, err := json.Marshal(cursors)
	if err != nil {
		return
	}
	_ = os.WriteFile(m.cursorPath(provider, appID), data, 0o600)
}

// deliver hands a new inbound text to the auto-reply hook when the provider is
// bound to an assistant.
func (m *Manager) deliver(provider Provider, chatID, text string) {
	if strings.TrimSpace(text) == "" {
		return
	}
	m.mu.Lock()
	f, err := m.load()
	hook := m.onInbound
	m.mu.Unlock()
	if err != nil || hook == nil {
		return
	}
	botID := f.Bindings[string(provider)]
	if botID == "" {
		return
	}
	hook(provider, botID, chatID, text)
}

// feishuPollLoop polls chats + messages every 8s.
func (m *Manager) feishuPollLoop(ctx context.Context, provider Provider, appID string) {
	cursors := m.loadCursors(provider, appID)
	first := len(cursors) == 0
	for {
		if ctx.Err() != nil {
			return
		}
		m.feishuPollOnce(provider, appID, cursors, &first)
		m.saveCursors(provider, appID, cursors)
		if !waitContext(ctx, 8*time.Second) {
			return
		}
	}
}

func (m *Manager) feishuPollOnce(provider Provider, appID string, cursors map[string]int64, first *bool) {
	out, err := m.feishuChats(provider)
	if err != nil {
		return
	}
	chats, _ := out["chats"].([]Chat)
	c := m.cache(provider)
	c.mu.Lock()
	c.chats = append([]Chat{}, chats...)
	c.mu.Unlock()

	for i, chat := range chats {
		if i >= 30 {
			break
		}
		msgOut, err := m.feishuMessages(provider, chat.ChatID)
		if err != nil {
			continue
		}
		items, _ := msgOut["messages"].([]Message)
		newest := int64(0)
		for _, msg := range items {
			if msg.CreatedAt > newest {
				newest = msg.CreatedAt
			}
		}
		if *first {
			if cursors[chat.ChatID] < newest {
				cursors[chat.ChatID] = newest
			}
			continue
		}
		cursor := cursors[chat.ChatID]
		var fresh []Message
		for _, msg := range items {
			if msg.CreatedAt > cursor && !msg.Outgoing {
				fresh = append(fresh, msg)
			}
		}
		c.mu.Lock()
		list := c.byChat[chat.ChatID]
		for _, msg := range fresh {
			if c.seen[msg.MessageID] {
				continue
			}
			c.seen[msg.MessageID] = true
			list = append(list, msg)
		}
		if len(list) > 50 {
			list = list[len(list)-50:]
		}
		c.byChat[chat.ChatID] = list
		c.mu.Unlock()

		if chat.ChatMode == "p2p" {
			texts := make([]string, 0, len(fresh))
			for _, msg := range fresh {
				if (msg.MsgType == "text" || msg.MsgType == "post") && strings.TrimSpace(msg.Text) != "" {
					texts = append(texts, msg.Text)
				}
			}
			if len(texts) > 0 {
				m.deliver(provider, chat.ChatID, strings.Join(texts, "\n"))
			}
		}
		if newest > cursor {
			cursors[chat.ChatID] = newest
		}
	}
	*first = false
}

// telegramPollLoop uses getUpdates long polling (25s window).
func (m *Manager) telegramPollLoop(ctx context.Context, appID string) {
	offset := m.loadCursors(Telegram, appID)["offset"]
	first := offset == 0
	pause := func() bool { return waitContext(ctx, 5*time.Second) }
	for {
		if ctx.Err() != nil {
			return
		}
		m.mu.Lock()
		f, err := m.load()
		account, ok := f.Providers[string(Telegram)]
		m.mu.Unlock()
		if err != nil || !ok {
			if !pause() {
				return
			}
			continue
		}
		token, hasSecret := readSecret(Telegram, account.AppID)
		if !hasSecret {
			if !pause() {
				return
			}
			continue
		}
		out, err := m.telegramCall(token, "getUpdates", map[string]any{
			"offset": offset, "timeout": 25,
		})
		if err != nil {
			if !pause() {
				return
			}
			continue
		}
		updates, _ := out["result"].([]any)
		for _, raw := range updates {
			update, _ := raw.(map[string]any)
			if id, ok := update["update_id"].(float64); ok {
				offset = int64(id) + 1
			}
			message, _ := update["message"].(map[string]any)
			if message == nil {
				continue
			}
			chat, _ := message["chat"].(map[string]any)
			chatID := ""
			if id, ok := chat["id"].(float64); ok {
				chatID = fmt.Sprintf("%.0f", id)
			}
			text, _ := message["text"].(string)
			if chatID == "" {
				continue
			}
			// Cache the conversation (Telegram has no list API).
			c := m.cache(Telegram)
			c.mu.Lock()
			found := false
			for _, existing := range c.chats {
				if existing.ChatID == chatID {
					found = true
				}
			}
			if !found {
				name, _ := chat["title"].(string)
				if name == "" {
					name, _ = chat["username"].(string)
				}
				if name == "" {
					name, _ = chat["first_name"].(string)
				}
				chatType, _ := chat["type"].(string)
				c.chats = append(c.chats, Chat{
					ChatID: chatID, Name: name, ChatMode: chatType,
					ChatType: chatType, Cached: true,
				})
			}
			msgID := ""
			if id, ok := message["message_id"].(float64); ok {
				msgID = fmt.Sprintf("%.0f", id)
			}
			if !c.seen[msgID] {
				c.seen[msgID] = true
				c.byChat[chatID] = append(c.byChat[chatID], Message{
					MessageID: msgID, ChatID: chatID, SenderType: "user",
					MsgType: "text", Text: text, CreatedAt: time.Now().UnixMilli(),
				})
			}
			c.mu.Unlock()
			if !first && strings.TrimSpace(text) != "" {
				m.deliver(Telegram, chatID, text)
			}
		}
		m.saveCursors(Telegram, appID, map[string]int64{"offset": offset})
		first = false
	}
}

var _ = sync.Mutex{}
