package im

// DingTalk Stream Mode listener: open-dingtalk's official SDK owns the
// gateway handshake, WebSocket, reconnection, pings and ACKs. Pally keeps the
// conversation cache and auto-reply hook.

import (
	"context"
	"fmt"
	"time"

	"github.com/open-dingtalk/dingtalk-stream-sdk-go/chatbot"
	"github.com/open-dingtalk/dingtalk-stream-sdk-go/client"
)

const dingtalkBotMsgTopic = "/v1.0/im/bot/messages/get"

// dingtalkStreamLoop reconnects forever through the SDK-managed client.
func (m *Manager) dingtalkStreamLoop(ctx context.Context) {
	for {
		if ctx.Err() != nil {
			return
		}
		if err := m.dingtalkStreamOnce(ctx); err != nil {
			if !waitContext(ctx, 10*time.Second) {
				return
			}
		} else if !waitContext(ctx, 3*time.Second) {
			return
		}
	}
}

func (m *Manager) dingtalkStreamOnce(ctx context.Context) error {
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

	cli := client.NewStreamClient(client.WithAppCredential(
		client.NewAppCredentialConfig(account.AppID, secret),
	))
	cli.RegisterChatBotCallbackRouter(func(_ context.Context, data *chatbot.BotCallbackDataModel) ([]byte, error) {
		if msg, ok := m.dingtalkCallbackMessage(account.AppID, data); ok {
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
			c.chats = append([]Chat{{ChatID: msg.ChatID, Name: msg.Sender, Cached: true}}, c.chats...)
			if len(c.chats) > 20 {
				c.chats = c.chats[:20]
			}
			c.mu.Unlock()
			if inserted {
				m.deliver(DingTalk, msg.ChatID, msg.Text)
			}
		}
		return nil, nil
	})

	runErr := make(chan error, 1)
	go func() { runErr <- cli.Start(ctx) }()
	defer cli.Close()

	select {
	case <-ctx.Done():
		return ctx.Err()
	case err := <-runErr:
		return err
	}
}

// dingtalkCallbackMessage normalizes one SDK callback model.
func (m *Manager) dingtalkCallbackMessage(_ string, data *chatbot.BotCallbackDataModel) (Message, bool) {
	if data == nil || data.MsgId == "" {
		return Message{}, false
	}
	chatID := data.SenderStaffId
	if data.ConversationType == "2" {
		chatID = data.ConversationId
	}
	if chatID == "" {
		return Message{}, false
	}
	text := ""
	switch data.Msgtype {
	case "text":
		text = data.Text.Content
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
		text = "[" + data.Msgtype + "]"
	}
	sender := data.SenderNick
	if sender == "" {
		sender = "用户"
	}
	return Message{
		MessageID: data.MsgId, ChatID: chatID, Sender: sender,
		SenderType: "user", MsgType: data.Msgtype, Text: text,
	}, true
}
