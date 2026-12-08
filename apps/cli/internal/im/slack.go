package im

// Slack Socket Mode listener: slack-go/slack owns the managed WebSocket,
// reconnection, ACKs and Web API calls. Pally keeps the conversation cache and
// the auto-reply hook. Both tokens stay in the OS keychain.

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/slack-go/slack"
	"github.com/slack-go/slack/slackevents"
	"github.com/slack-go/slack/socketmode"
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

// slackSocketLoop reconnects forever through the SDK-managed Socket Mode client.
func (m *Manager) slackSocketLoop(ctx context.Context) {
	for {
		if ctx.Err() != nil {
			return
		}
		if err := m.slackSocketOnce(ctx); err != nil {
			if !waitContext(ctx, 10*time.Second) {
				return
			}
		} else if !waitContext(ctx, 3*time.Second) {
			return
		}
	}
}

func (m *Manager) slackSocketOnce(ctx context.Context) error {
	botToken, appToken, err := m.slackCredentials()
	if err != nil {
		return err
	}
	api := slack.New(botToken,
		slack.OptionAppLevelToken(appToken),
		slack.OptionHTTPClient(m.http),
	)
	client := socketmode.New(api)

	runErr := make(chan error, 1)
	go func() { runErr <- client.RunContext(ctx) }()

	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case err := <-runErr:
			return err
		case evt := <-client.Events:
			m.handleSlackSocketEvent(client, evt)
		}
	}
}

func (m *Manager) handleSlackSocketEvent(client *socketmode.Client, evt socketmode.Event) {
	if evt.Type != socketmode.EventTypeEventsAPI {
		return
	}
	if evt.Request != nil {
		_ = client.Ack(*evt.Request)
	}
	apiEvent, ok := evt.Data.(slackevents.EventsAPIEvent)
	if !ok {
		return
	}
	var msg Message
	var matched bool
	switch inner := apiEvent.InnerEvent.Data.(type) {
	case *slackevents.MessageEvent:
		msg, matched = m.slackMessageEvent(inner)
	case *slackevents.AppMentionEvent:
		msg, matched = m.slackMentionEvent(inner)
	}
	if !matched {
		return
	}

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

// slackMessageEvent normalizes a Slack message event; bot messages and edits
// are dropped. DMs always reply; channel messages need an app_mention.
func (m *Manager) slackMessageEvent(ev *slackevents.MessageEvent) (Message, bool) {
	if ev == nil || ev.BotID != "" || ev.SubType != "" {
		return Message{}, false
	}
	if !ev.IsIM() {
		return Message{}, false
	}
	text := strings.TrimSpace(ev.Text)
	if text == "" || strings.TrimSpace(ev.Channel) == "" {
		return Message{}, false
	}
	return Message{
		MessageID:  slackEventID(ev.ClientMsgID, ev.TimeStamp),
		ChatID:     ev.Channel,
		Sender:     slackSender(ev.User),
		SenderType: "user", MsgType: "text", Text: text,
		CreatedAt: slackEventTime(ev.EventTimeStamp),
	}, true
}

func (m *Manager) slackMentionEvent(ev *slackevents.AppMentionEvent) (Message, bool) {
	if ev == nil {
		return Message{}, false
	}
	text := strings.TrimSpace(ev.Text)
	if text == "" || strings.TrimSpace(ev.Channel) == "" {
		return Message{}, false
	}
	return Message{
		MessageID:  slackEventID("", ev.TimeStamp),
		ChatID:     ev.Channel,
		Sender:     slackSender(ev.User),
		SenderType: "user", MsgType: "text", Text: text,
		CreatedAt: slackEventTime(ev.EventTimeStamp),
	}, true
}

func slackEventID(clientMsgID, ts string) string {
	if clientMsgID != "" {
		return clientMsgID
	}
	return ts
}

func slackSender(user string) string {
	if user != "" {
		return "<@" + user + ">"
	}
	return "Slack 用户"
}

func slackEventTime(ts string) int64 {
	var f float64
	if _, err := fmt.Sscanf(ts, "%f", &f); err != nil {
		return 0
	}
	return int64(f * 1000)
}
