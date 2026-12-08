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
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/slack-go/slack"
	"github.com/zalando/go-keyring"
)

const (
	service = "dev.pally.runtime"
	account = "slack-user"
)

// SaveCredentials stores the OAuth credentials in the OS keychain.
func SaveCredentials(creds Credentials) error {
	creds.AccessToken = strings.TrimSpace(creds.AccessToken)
	if !strings.HasPrefix(creds.AccessToken, "xoxp-") {
		return fmt.Errorf("用户 token 必须以 xoxp- 开头")
	}
	blob, err := json.Marshal(creds)
	if err != nil {
		return err
	}
	if err := keyring.Set(service, account, string(blob)); err != nil {
		return fmt.Errorf("写入 Keychain 失败：%w", err)
	}
	return nil
}

// LoadCredentials reads the stored credentials. A plain xoxp token written by
// earlier versions is still accepted.
func LoadCredentials() (Credentials, bool) {
	out, err := keyring.Get(service, account)
	if err != nil {
		return Credentials{}, false
	}
	out = strings.TrimSpace(out)
	if strings.HasPrefix(out, "xoxp-") {
		return Credentials{AccessToken: out}, true
	}
	var creds Credentials
	if json.Unmarshal([]byte(out), &creds) != nil || !strings.HasPrefix(creds.AccessToken, "xoxp-") {
		return Credentials{}, false
	}
	return creds, true
}

// SaveToken stores a manually pasted user token.
func SaveToken(token string) error {
	return SaveCredentials(Credentials{AccessToken: token})
}

// Token reads the stored access token.
func Token() (string, bool) {
	creds, ok := LoadCredentials()
	return creds.AccessToken, ok
}

// DeleteToken removes the stored credentials.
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
	TS          string
	User        string
	Text        string
	ThreadTS    string
	Replies     int
	ChannelID   string
	ChannelName string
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
	mu    sync.Mutex
	creds Credentials
	api   *slack.Client
}

// New builds a client from a manually pasted user token.
func New(token string) *Client {
	return NewFromCredentials(Credentials{AccessToken: token})
}

// NewFromCredentials builds a client that can refresh rotating tokens.
func NewFromCredentials(creds Credentials) *Client {
	return &Client{creds: creds, api: slack.New(creds.AccessToken)}
}

// Credentials returns a copy of the current credentials.
func (c *Client) Credentials() Credentials {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.creds
}

// client refreshes an expired rotating token before the next API call.
func (c *Client) client(ctx context.Context) (*slack.Client, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.creds.ExpiresAt > 0 && time.Now().UnixMilli() >= c.creds.ExpiresAt {
		if c.creds.RefreshToken == "" {
			return nil, fmt.Errorf("Slack 用户 token 已过期，请重新授权")
		}
		next, err := Refresh(ctx, c.creds)
		if err != nil {
			return nil, err
		}
		if err := SaveCredentials(next); err != nil {
			return nil, err
		}
		c.creds = next
		c.api = slack.New(next.AccessToken)
	}
	return c.api, nil
}

// Identity verifies the token and returns its owner.
func (c *Client) Identity(ctx context.Context) (Identity, error) {
	api, err := c.client(ctx)
	if err != nil {
		return Identity{}, err
	}
	resp, err := api.AuthTestContext(ctx)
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
	api, err := c.client(ctx)
	if err != nil {
		return nil, err
	}
	var out []Channel
	cursor := ""
	for page := 0; page < 5; page++ {
		resp, next, err := api.GetConversationsContext(ctx, &slack.GetConversationsParameters{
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
	api, err := c.client(ctx)
	if err != nil {
		return nil, err
	}
	resp, err := api.GetConversationHistoryContext(ctx, &slack.GetConversationHistoryParameters{
		ChannelID: channelID,
		Limit:     80,
	})
	if err != nil {
		return nil, fmt.Errorf("读取 Slack 消息失败：%w", err)
	}
	out := make([]Message, 0, len(resp.Messages))
	for i := len(resp.Messages) - 1; i >= 0; i-- {
		if m := convert(resp.Messages[i].Msg, channelID); m != nil {
			out = append(out, *m)
		}
	}
	return out, nil
}

// Thread reads one message thread in chronological order.
func (c *Client) Thread(ctx context.Context, channelID, threadTS string) ([]Message, error) {
	api, err := c.client(ctx)
	if err != nil {
		return nil, err
	}
	msgs, _, _, err := api.GetConversationRepliesContext(ctx, &slack.GetConversationRepliesParameters{
		ChannelID: channelID,
		Timestamp: threadTS,
		Limit:     100,
	})
	if err != nil {
		return nil, fmt.Errorf("读取 Slack 线程失败：%w", err)
	}
	out := make([]Message, 0, len(msgs))
	for _, m := range msgs {
		if v := convert(m.Msg, channelID); v != nil {
			out = append(out, *v)
		}
	}
	return out, nil
}

// Post sends a message as the user, optionally into a thread.
func (c *Client) Post(ctx context.Context, channelID, text, threadTS string) (string, error) {
	api, err := c.client(ctx)
	if err != nil {
		return "", err
	}
	opts := []slack.MsgOption{slack.MsgOptionText(text, false)}
	if threadTS != "" {
		opts = append(opts, slack.MsgOptionTS(threadTS))
	}
	_, ts, err := api.PostMessageContext(ctx, channelID, opts...)
	if err != nil {
		return "", fmt.Errorf("发送 Slack 消息失败：%w", err)
	}
	return ts, nil
}

// Search returns messages matching a workspace query under the user identity.
func (c *Client) Search(ctx context.Context, query string) ([]Message, error) {
	api, err := c.client(ctx)
	if err != nil {
		return nil, err
	}
	params := slack.NewSearchParameters()
	params.Count = 30
	hits, _, err := api.SearchContext(ctx, query, params)
	if err != nil {
		return nil, fmt.Errorf("搜索 Slack 失败：%w", err)
	}
	out := make([]Message, 0, len(hits.Matches))
	for _, hit := range hits.Matches {
		out = append(out, Message{
			TS: hit.Timestamp, User: hit.User, Text: hit.Text,
			ThreadTS: hit.Timestamp, ChannelID: hit.Channel.ID,
			ChannelName: hit.Channel.Name,
		})
	}
	return out, nil
}

// UserNames maps user IDs to display names for the message list.
func (c *Client) UserNames(ctx context.Context) (map[string]string, error) {
	api, err := c.client(ctx)
	if err != nil {
		return nil, err
	}
	users, err := api.GetUsersContext(ctx)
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

func convert(m slack.Msg, channelID string) *Message {
	if m.Text == "" || m.Hidden || m.SubType == "message_deleted" {
		return nil
	}
	thread := m.ThreadTimestamp
	if thread == "" {
		thread = m.Timestamp
	}
	return &Message{
		TS: m.Timestamp, User: m.User, Text: m.Text,
		ThreadTS: thread, Replies: m.ReplyCount, ChannelID: channelID,
	}
}
