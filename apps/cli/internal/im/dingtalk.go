package im

// DingTalk Stream Mode listener: the gateway handshake, WSS frames, one ACK per
// frame, and auto-reply on single chats. Group sends need the conversation id
// the callback carries, so the cache records the chat type too.

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"time"

	"github.com/gorilla/websocket"
)

func bytesReader(b []byte) *bytes.Reader { return bytes.NewReader(b) }

func urlQueryEscape(v string) string { return url.QueryEscape(v) }

const dingtalkBotMsgTopic = "/v1.0/im/bot/messages/get"

// dingtalkStreamLoop reconnects forever.
func (m *Manager) dingtalkStreamLoop(ctx context.Context) {
	for {
		if ctx.Err() != nil {
			return
		}
		err := m.dingtalkStreamOnce()
		if err != nil {
			if !waitContext(ctx, 10*time.Second) {
				return
			}
		} else if !waitContext(ctx, 3*time.Second) {
			return
		}
	}
}

func (m *Manager) dingtalkStreamOnce() error {
	m.mu.Lock()
	f, err := m.load()
	account, ok := f.Providers[string(DingTalk)]
	m.mu.Unlock()
	if err != nil || !ok {
		return fmt.Errorf("钉钉未连接")
	}
	secret, hasSecret := readSecret(DingTalk, account.AppID)
	if !hasSecret {
		return fmt.Errorf("钉钉凭据不在 Keychain 中，请重新连接")
	}
	body, _ := json.Marshal(map[string]any{
		"clientId":     account.AppID,
		"clientSecret": secret,
		"subscriptions": []any{
			map[string]any{"type": "CALLBACK", "topic": dingtalkBotMsgTopic},
		},
		"ua": "pally/1.0",
	})
	req, _ := http.NewRequest("POST", "https://api.dingtalk.com/v1.0/gateway/connections/open", bytesReader(body))
	req.Header.Set("Content-Type", "application/json")
	resp, err := m.http.Do(req)
	if err != nil {
		return fmt.Errorf("钉钉 Stream 网关请求失败：%w", err)
	}
	defer resp.Body.Close()
	var open map[string]any
	if err := json.NewDecoder(resp.Body).Decode(&open); err != nil {
		return fmt.Errorf("钉钉 Stream 网关响应失败：%w", err)
	}
	endpoint, _ := open["endpoint"].(string)
	if endpoint == "" {
		return fmt.Errorf("钉钉 Stream 网关响应缺少 endpoint")
	}
	ticket, _ := open["ticket"].(string)
	dialer := websocket.Dialer{HandshakeTimeout: 30 * time.Second}
	conn, _, err := dialer.Dial(endpoint+"?ticket="+urlQueryEscape(ticket), http.Header{})
	if err != nil {
		return fmt.Errorf("钉钉 WebSocket 连接失败：%w", err)
	}
	defer conn.Close()

	// Ping keepalive.
	done := make(chan struct{})
	defer close(done)
	go func() {
		ticker := time.NewTicker(30 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-done:
				return
			case <-ticker.C:
				_ = conn.WriteControl(websocket.PingMessage, nil, time.Now().Add(5*time.Second))
			}
		}
	}()

	for {
		_, data, err := conn.ReadMessage()
		if err != nil {
			return nil
		}
		var frame map[string]any
		if json.Unmarshal(data, &frame) != nil {
			continue
		}
		headers, _ := frame["headers"].(map[string]any)
		messageID, _ := headers["messageId"].(string)
		topic, _ := headers["topic"].(string)
		frameType, _ := frame["type"].(string)
		code := 404
		if frameType == "SYSTEM" && topic == "disconnect" {
			_ = conn.WriteMessage(websocket.TextMessage, ackFrame(messageID, 200))
			return nil
		}
		if frameType == "CALLBACK" && topic == dingtalkBotMsgTopic {
			dataText, _ := frame["data"].(string)
			var payload map[string]any
			if json.Unmarshal([]byte(dataText), &payload) == nil {
				if msg, ok := m.dingtalkMessage(account.AppID, payload); ok {
					c := m.cache(DingTalk)
					c.mu.Lock()
					inserted := !c.seen[msg.MessageID]
					if inserted {
						c.seen[msg.MessageID] = true
						c.byChat[msg.ChatID] = append(c.byChat[msg.ChatID], msg)
					}
					for i, chat := range c.chats {
						if chat.ChatID == msg.ChatID {
							c.chats = append(c.chats[:i], c.chats[i+1:]...)
							break
						}
					}
					chatType, _ := payload["conversationType"].(string)
					kind := "single"
					if chatType == "2" {
						kind = "group"
					}
					c.chats = append([]Chat{{ChatID: msg.ChatID, Name: msg.Sender, ChatType: kind, Cached: true}}, c.chats...)
					if len(c.chats) > 20 {
						c.chats = c.chats[:20]
					}
					c.mu.Unlock()
					if inserted {
						m.deliver(DingTalk, msg.ChatID, msg.Text)
					}
				}
			}
			code = 200
		}
		if err := conn.WriteMessage(websocket.TextMessage, ackFrame(messageID, code)); err != nil {
			return nil
		}
	}
}

func ackFrame(messageID string, code int) []byte {
	payload, _ := json.Marshal(map[string]any{
		"code": code,
		"headers": map[string]any{
			"messageId": messageID, "contentType": "application/json",
		},
		"message": func() string {
			if code == 200 {
				return "OK"
			}
			return "not implement"
		}(),
		"data": func() string {
			if code == 200 {
				return "Accepted"
			}
			return ""
		}(),
	})
	return payload
}

// dingtalkMessage normalizes one bot callback payload.
func (m *Manager) dingtalkMessage(appKey string, data map[string]any) (Message, bool) {
	msgID, _ := data["msgId"].(string)
	conversationType, _ := data["conversationType"].(string)
	senderStaff, _ := data["senderStaffId"].(string)
	chatID := senderStaff
	chatType := "single"
	if conversationType == "2" {
		chatID, _ = data["conversationId"].(string)
		chatType = "group"
	}
	if chatID == "" {
		return Message{}, false
	}
	msgType, _ := data["msgtype"].(string)
	text := ""
	switch msgType {
	case "text":
		if t, ok := data["text"].(map[string]any); ok {
			text, _ = t["content"].(string)
		}
	case "richText":
		text = "[富文本]"
	case "picture":
		text = "[图片]"
	case "audio":
		text = "[语音]"
	case "video":
		text = "[视频]"
	case "file":
		text = "[文件]"
	default:
		text = "[" + msgType + "]"
	}
	sender, _ := data["senderNick"].(string)
	if sender == "" {
		sender = "用户"
	}
	createdAt, _ := data["createAt"].(float64)
	return Message{
		MessageID: msgID, ChatID: chatID, Sender: sender,
		SenderType: "user", MsgType: msgType, Text: text,
		CreatedAt: int64(createdAt),
	}, chatType != ""
}
