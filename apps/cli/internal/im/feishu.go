package im

// Feishu / Lark IM implemented with larksuite/oapi-sdk-go. The SDK manages
// tenant tokens, request signing and retries; Pally keeps only credential
// loading and its own normalization.

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"strings"

	lark "github.com/larksuite/oapi-sdk-go/v3"
	larkauth "github.com/larksuite/oapi-sdk-go/v3/service/auth/v3"
	larkim "github.com/larksuite/oapi-sdk-go/v3/service/im/v1"
)

func feishuBase(provider Provider, domain string) string {
	if provider == Lark || domain == "lark" {
		return lark.LarkBaseUrl
	}
	return lark.FeishuBaseUrl
}

// feishuClient returns a client with the correct Feishu/Lark endpoint. Tokens
// are fetched and cached by the SDK on first use.
func (m *Manager) feishuClient(provider Provider) (*lark.Client, error) {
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
	return lark.NewClient(account.AppID, secret,
		lark.WithOpenBaseUrl(feishuBase(provider, account.Domain)),
	), nil
}

// feishuToken verifies the app credentials through the SDK's tenant token API.
func (m *Manager) feishuToken(provider Provider, domain, appID, appSecret string) (string, error) {
	client := lark.NewClient(appID, appSecret, lark.WithOpenBaseUrl(feishuBase(provider, domain)))
	body := larkauth.NewInternalTenantAccessTokenReqBodyBuilder().
		AppId(appID).AppSecret(appSecret).Build()
	resp, err := client.Auth.V3.TenantAccessToken.Internal(context.Background(),
		larkauth.NewInternalTenantAccessTokenReqBuilder().Body(body).Build())
	if err != nil {
		return "", fmt.Errorf("飞书鉴权失败：%w", err)
	}
	if !resp.Success() || resp.Data == nil || resp.Data.TenantAccessToken == nil || *resp.Data.TenantAccessToken == "" {
		return "", fmt.Errorf("飞书鉴权失败（%d）：%s", resp.Code, resp.Msg)
	}
	return *resp.Data.TenantAccessToken, nil
}

func (m *Manager) feishuChats(provider Provider) (map[string]any, error) {
	client, err := m.feishuClient(provider)
	if err != nil {
		return nil, err
	}
	req := larkim.NewListChatReqBuilder().PageSize(50).Build()
	resp, err := client.Im.V1.Chat.List(context.Background(), req)
	if err != nil {
		return nil, fmt.Errorf("请求飞书失败：%w", err)
	}
	if !resp.Success() {
		return nil, fmt.Errorf("飞书接口失败（%d）：%s", resp.Code, resp.Msg)
	}
	chats := []Chat{}
	data := resp.Data
	if data != nil {
		for _, item := range data.Items {
			if item == nil || larkString(item.ChatId) == "" {
				continue
			}
			chats = append(chats, Chat{
				ChatID:      larkString(item.ChatId),
				Name:        larkString(item.Name),
				Description: larkString(item.Description),
				ChatMode:    larkString(item.ChatMode),
				External:    larkBool(item.External),
			})
		}
	}
	hasMore := data != nil && larkBool(data.HasMore)
	return map[string]any{"chats": chats, "has_more": hasMore}, nil
}

func (m *Manager) feishuMessages(provider Provider, chatID string) (map[string]any, error) {
	client, err := m.feishuClient(provider)
	if err != nil {
		return nil, err
	}
	req := larkim.NewListMessageReqBuilder().
		ContainerIdType("chat").ContainerId(chatID).
		PageSize(50).SortType("ByCreateTimeDesc").Build()
	resp, err := client.Im.V1.Message.List(context.Background(), req)
	if err != nil {
		return nil, fmt.Errorf("请求飞书失败：%w", err)
	}
	if !resp.Success() {
		return nil, fmt.Errorf("飞书接口失败（%d）：%s", resp.Code, resp.Msg)
	}
	messages := []Message{}
	if resp.Data != nil {
		for _, item := range resp.Data.Items {
			if msg, ok := normalizeFeishuMessage(item, chatID); ok {
				messages = append(messages, msg)
			}
		}
	}
	// Newest first from the API; the UI reads oldest → newest.
	sort.SliceStable(messages, func(i, j int) bool { return messages[i].CreatedAt < messages[j].CreatedAt })
	hasMore := resp.Data != nil && larkBool(resp.Data.HasMore)
	return map[string]any{"messages": messages, "has_more": hasMore}, nil
}

func normalizeFeishuMessage(item *larkim.Message, chatID string) (Message, bool) {
	if item == nil || larkString(item.MessageId) == "" {
		return Message{}, false
	}
	msgType := larkString(item.MsgType)
	text := ""
	content := ""
	if item.Body != nil {
		content = larkString(item.Body.Content)
	}
	switch msgType {
	case "text":
		var parsed map[string]any
		if json.Unmarshal([]byte(content), &parsed) == nil {
			text, _ = parsed["text"].(string)
		}
	default:
		text = "[" + msgType + "]"
	}
	senderID, senderType := "", ""
	if item.Sender != nil {
		senderID = larkString(item.Sender.Id)
		senderType = larkString(item.Sender.SenderType)
	}
	var createdAt int64
	if created := larkString(item.CreateTime); created != "" {
		fmt.Sscanf(created, "%d", &createdAt)
	}
	return Message{
		MessageID: larkString(item.MessageId), ChatID: chatID,
		Sender: senderID, SenderType: senderType,
		Outgoing: senderType == "app", MsgType: msgType,
		Text: text, CreatedAt: createdAt,
	}, true
}

func (m *Manager) feishuSend(provider Provider, chatID, text string) (map[string]any, error) {
	client, err := m.feishuClient(provider)
	if err != nil {
		return nil, err
	}
	content, _ := json.Marshal(map[string]string{"text": text})
	body := larkim.NewCreateMessageReqBodyBuilder().
		ReceiveId(chatID).MsgType("text").Content(string(content)).Build()
	req := larkim.NewCreateMessageReqBuilder().ReceiveIdType("chat_id").Body(body).Build()
	resp, err := client.Im.V1.Message.Create(context.Background(), req)
	if err != nil {
		return nil, fmt.Errorf("请求飞书失败：%w", err)
	}
	if !resp.Success() {
		return nil, fmt.Errorf("飞书接口失败（%d）：%s", resp.Code, resp.Msg)
	}
	messageID := ""
	if resp.Data != nil {
		messageID = larkString(resp.Data.MessageId)
	}
	return map[string]any{"message_id": messageID, "chat_id": chatID}, nil
}

func larkString(v *string) string {
	if v == nil {
		return ""
	}
	return strings.TrimSpace(*v)
}

func larkBool(v *bool) bool {
	return v != nil && *v
}
