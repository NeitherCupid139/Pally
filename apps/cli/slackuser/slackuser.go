// [INPUT]: 依赖 slack-go/slack 的 Web API 与 zalando/go-keyring 的系统钥匙串
// [OUTPUT]: 导出 Client、Channel、Message、Identity 及用户 token 的存取函数
// [POS]: apps/cli 中 Slack 用户身份读写的唯一实现，供进程内门面使用；不含 Bot 长连接
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

// Package slackuser implements Slack access under the user's own identity.
//
// A user token (xoxp) can read the conversations the person sees and post as
// that person. It is not a full desktop client: Slack does not grant the
// `client` scope to third-party apps, so realtime events stay on the bot side.
package slackuser

import (
	"context"
	"fmt"
	"sort"
	"strings"

	"github.com/slack-go/slack"
	"github.com/zalando/go-keyring"
)

const (
	service = "dev.pally.runtime"
	account = "slack-user"
)

// SaveToken validates and stores a user token in the OS keychain.
func SaveToken(token string) error {
	token = strings.TrimSpace(token)
	if !strings.HasPrefix(token, "xoxp-") {
		return fmt.Errorf("用户 token 必须以 xoxp- 开头")
	}
	if err := keyring.Set(service, account, token); err != nil {
		return fmt.Errorf("写入 Keychain 失败：%w", err)
	}
	return nil
}

// Token reads the stored user token. The second result is false when absent.
func Token() (string, bool) {
	out, err := keyring.Get(service, account)
	if err != nil {
		return "", false
	}
	out = strings.TrimSpace(out)
	return out, out != ""
}

// DeleteToken removes the stored user token.
func DeleteToken() error {
	if err := keyring.Delete(service, account); err != nil {
		return fmt.Errorf("删除 Keychain 凭据失败：%w", err)
	}
	return nil
}

// Channel is a conversation the user can see.
type Channel struct {
	ID     string
	UserID string // the person on the other end of a DM
	Name   string
	Kind   string // channel, private, dm, group
	Topic  string
	Unread int
	LastTS string
}

// Message is one message rendered by the desktop client.
type Message struct {
	TS       string
	User     string
	Text     string
	ThreadTS string
	Replies  int
}

// Identity describes the token owner and workspace.
type Identity struct {
	UserID   string
	UserName string
	TeamID   string
	Team     string
}

// Client calls the Slack Web API as the user.
type Client struct {
	api *slack.Client
}

// New builds a client from a user token.
func New(token string) *Client {
	return &Client{api: slack.New(token)}
}

// Identity verifies the token and returns its owner.
func (c *Client) Identity(ctx context.Context) (Identity, error) {
	resp, err := c.api.AuthTestContext(ctx)
	if err != nil {
		return Identity{}, fmt.Errorf("Slack 用户身份校验失败：%w", err)
	}
	return Identity{
		UserID:   resp.UserID,
		UserName: resp.User,
		TeamID:   resp.TeamID,
		Team:     resp.Team,
	}, nil
}

// Channels lists the conversations the user is in. It reads at most five
// pages so a large workspace cannot stall the UI on first open.
func (c *Client) Channels(ctx context.Context) ([]Channel, error) {
	var out []Channel
	cursor := ""
	for page := 0; page < 5; page++ {
		resp, next, err := c.api.GetConversationsContext(ctx, &slack.GetConversationsParameters{
			Cursor:          cursor,
			ExcludeArchived: true,
			Limit:           200,
			Types:           []string{"public_channel", "private_channel", "im", "mpim"},
		})
		if err != nil {
			return nil, fmt.Errorf("读取 Slack 会话失败：%w", err)
		}
		for _, ch := range resp {
			kind := "channel"
			name := ch.Name
			switch {
			case ch.IsIM:
				kind = "dm"
				name = "@" + ch.User
			case ch.IsMpIM:
				kind = "group"
				if name == "" {
					name = "群聊"
				}
			case ch.IsPrivate:
				kind = "private"
			}
			last := ""
			if ch.Latest != nil {
				last = ch.Latest.Timestamp
			}
			out = append(out, Channel{
				ID: ch.ID, UserID: ch.User, Name: name, Kind: kind, Topic: ch.Topic.Value,
				Unread: ch.UnreadCountDisplay, LastTS: last,
			})
		}
		if next == "" {
			break
		}
		cursor = next
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].LastTS != out[j].LastTS {
			return out[i].LastTS > out[j].LastTS
		}
		return out[i].ID < out[j].ID
	})
	return out, nil
}

// History reads the newest messages of one conversation in chronological order.
func (c *Client) History(ctx context.Context, channelID string) ([]Message, error) {
	resp, err := c.api.GetConversationHistoryContext(ctx, &slack.GetConversationHistoryParameters{
		ChannelID: channelID,
		Limit:     80,
	})
	if err != nil {
		return nil, fmt.Errorf("读取 Slack 消息失败：%w", err)
	}
	out := make([]Message, 0, len(resp.Messages))
	for i := len(resp.Messages) - 1; i >= 0; i-- {
		if m := convert(resp.Messages[i].Msg); m != nil {
			out = append(out, *m)
		}
	}
	return out, nil
}

// Thread reads one message thread in chronological order.
func (c *Client) Thread(ctx context.Context, channelID, threadTS string) ([]Message, error) {
	msgs, _, _, err := c.api.GetConversationRepliesContext(ctx, &slack.GetConversationRepliesParameters{
		ChannelID: channelID,
		Timestamp: threadTS,
		Limit:     100,
	})
	if err != nil {
		return nil, fmt.Errorf("读取 Slack 线程失败：%w", err)
	}
	out := make([]Message, 0, len(msgs))
	for _, m := range msgs {
		if v := convert(m.Msg); v != nil {
			out = append(out, *v)
		}
	}
	return out, nil
}

// Post sends a message as the user, optionally into a thread.
func (c *Client) Post(ctx context.Context, channelID, text, threadTS string) (string, error) {
	opts := []slack.MsgOption{slack.MsgOptionText(text, false)}
	if threadTS != "" {
		opts = append(opts, slack.MsgOptionTS(threadTS))
	}
	_, ts, err := c.api.PostMessageContext(ctx, channelID, opts...)
	if err != nil {
		return "", fmt.Errorf("发送 Slack 消息失败：%w", err)
	}
	return ts, nil
}

// UserNames maps user IDs to display names for the message list.
func (c *Client) UserNames(ctx context.Context) (map[string]string, error) {
	users, err := c.api.GetUsersContext(ctx)
	if err != nil {
		return nil, fmt.Errorf("读取 Slack 用户失败：%w", err)
	}
	out := make(map[string]string, len(users))
	for _, u := range users {
		name := u.Profile.DisplayName
		if name == "" {
			name = u.RealName
		}
		if name == "" {
			name = u.Name
		}
		out[u.ID] = name
	}
	return out, nil
}

func convert(m slack.Msg) *Message {
	if m.Text == "" || m.Hidden || m.SubType == "message_deleted" {
		return nil
	}
	thread := m.ThreadTimestamp
	if thread == "" {
		thread = m.Timestamp
	}
	return &Message{
		TS: m.Timestamp, User: m.User, Text: m.Text,
		ThreadTS: thread, Replies: m.ReplyCount,
	}
}
