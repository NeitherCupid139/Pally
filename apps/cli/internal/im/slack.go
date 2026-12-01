package im

// Slack Socket Mode listener: WSS frames from Slack, one ACK per envelope, and
// auto-reply on DMs and @mentions. The bot token sends; the app-level token
// opens the socket. Credentials are one JSON blob in the keychain.

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/gorilla/websocket"
)

// slackTokens parses the stored blob.
func slackTokens(blob string) (bot, app string, err error) {
	var tokens struct {
		Bot string `json:"bot"`
		App string `json:"app"`
	}
	if json.Unmarshal([]byte(blob), &tokens) != nil || tokens.Bot == "" || tokens.App == "" {
		return "", "", fmt.Errorf("Slack 凭据缓存不合法，请重新连接")
	}
	return tokens.Bot, tokens.App, nil
}

func (m *Manager) slackCredentials() (bot, app string, err error) {
	m.mu.Lock()
	f, loadErr := m.load()
	account, ok := f.Providers[string(Slack)]
	m.mu.Unlock()
	if loadErr != nil || !ok {
		return "", "", fmt.Errorf("Slack 未连接：先在通讯页填写两个 token")
	}
	blob, hasSecret := readSecret(Slack, account.AppID)
	if !hasSecret {
		return "", "", fmt.Errorf("Slack 凭据不在 Keychain 中，请重新连接")
	}
	return slackTokens(blob)
}

// slackSocketLoop reconnects forever.
func (m *Manager) slackSocketLoop(ctx context.Context) {
	for {
		if ctx.Err() != nil {
			return
		}
		err := m.slackSocketOnce()
		if err != nil {
			if !waitContext(ctx, 10*time.Second) {
				return
			}
		} else if !waitContext(ctx, 3*time.Second) {
			return
		}
	}
}

func (m *Manager) slackSocketOnce() error {
	_, app, err := m.slackCredentials()
	if err != nil {
		return err
	}
	open, err := m.slackWebAPI(app, "apps.connections.open", map[string]any{})
	if err != nil {
		return err
	}
	wsURL, _ := open["url"].(string)
	if wsURL == "" {
		return fmt.Errorf("Slack apps.connections.open 响应缺少 url")
	}
	dialer := websocket.Dialer{HandshakeTimeout: 30 * time.Second}
	conn, _, err := dialer.Dial(wsURL, http.Header{})
	if err != nil {
		return fmt.Errorf("Slack WebSocket 连接失败：%w", err)
	}
	defer conn.Close()
	_ = conn.SetReadDeadline(time.Now().Add(30 * time.Minute))
	// Slack pings; answer with pongs ourselves.
	conn.SetPingHandler(func(appData string) error {
		return conn.WriteControl(websocket.PongMessage, []byte(appData), time.Now().Add(5*time.Second))
	})
	for {
		_, data, err := conn.ReadMessage()
		if err != nil {
			return nil // closed / TTL: reconnect
		}
		var frame map[string]any
		if json.Unmarshal(data, &frame) != nil {
			continue
		}
		envelopeID, _ := frame["envelope_id"].(string)
		// ACK within 3s, before handling.
		if envelopeID != "" {
			ack, _ := json.Marshal(map[string]string{"envelope_id": envelopeID})
			_ = conn.WriteMessage(websocket.TextMessage, ack)
		}
		if frameType, _ := frame["type"].(string); frameType != "events_api" {
			continue
		}
		payload, _ := frame["payload"].(map[string]any)
		event, _ := payload["event"].(map[string]any)
		if msg, ok := m.slackEventMessage(event); ok {
			c := m.cache(Slack)
			c.mu.Lock()
			inserted := false
			if !c.seen[msg.MessageID] {
				c.seen[msg.MessageID] = true
				c.byChat[msg.ChatID] = append(c.byChat[msg.ChatID], msg)
				inserted = true
			}
			// LRU conversation list.
			for i, chat := range c.chats {
				if chat.ChatID == msg.ChatID {
					c.chats = append(c.chats[:i], c.chats[i+1:]...)
					break
				}
			}
			c.chats = append([]Chat{{ChatID: msg.ChatID, Name: msg.Sender, Cached: true}}, c.chats...)
			if len(c.chats) > 20 {
				c.chats = c.chats[:20]
			}
			c.mu.Unlock()
			if inserted {
				m.deliver(Slack, msg.ChatID, msg.Text)
			}
		}
	}
}

// slackEventMessage normalizes a Slack event; bot messages and edits are
// dropped. DMs always reply; channel messages only when the bot is mentioned.
func (m *Manager) slackEventMessage(event map[string]any) (Message, bool) {
	if event == nil {
		return Message{}, false
	}
	if _, isBot := event["bot_id"].(string); isBot {
		return Message{}, false
	}
	if _, hasSubtype := event["subtype"].(string); hasSubtype {
		return Message{}, false
	}
	eventType, _ := event["type"].(string)
	isDM := event["channel_type"] == "im"
	isMention := eventType == "app_mention"
	if eventType != "message" && eventType != "app_mention" {
		return Message{}, false
	}
	if !isDM && !isMention {
		return Message{}, false
	}
	text, _ := event["text"].(string)
	text = strings.TrimSpace(text)
	channel, _ := event["channel"].(string)
	if text == "" || strings.TrimSpace(channel) == "" {
		return Message{}, false
	}
	sender, _ := event["user"].(string)
	if sender != "" {
		sender = "<@" + sender + ">"
	} else {
		sender = "Slack 用户"
	}
	msgID, _ := event["client_msg_id"].(string)
	if msgID == "" {
		msgID, _ = event["ts"].(string)
	}
	var createdAt int64
	if ts, ok := event["event_ts"].(string); ok {
		var f float64
		fmt.Sscanf(ts, "%f", &f)
		createdAt = int64(f * 1000)
	}
	return Message{
		MessageID: msgID, ChatID: channel, Sender: sender,
		SenderType: "user", MsgType: "text", Text: text, CreatedAt: createdAt,
	}, true
}
