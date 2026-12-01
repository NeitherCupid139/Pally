package wechat

import "testing"

func TestBodyFromItemsReadsTextVoiceAndMedia(t *testing.T) {
	cases := []struct {
		items []any
		typ   string
		text  string
	}{
		{[]any{map[string]any{"type": float64(itemText), "text_item": map[string]any{"text": "你好"}}}, "text", "你好"},
		{[]any{map[string]any{"type": float64(itemVoice), "voice_item": map[string]any{"text": "语音转写"}}}, "voice", "语音转写"},
		{[]any{map[string]any{"type": float64(itemVoice)}}, "voice", "[语音]"},
		{[]any{map[string]any{"type": float64(itemImage)}}, "image", "[图片]"},
		{[]any{}, "unknown", ""},
	}
	for _, c := range cases {
		typ, text := bodyFromItems(c.items)
		if typ != c.typ || text != c.text {
			t.Fatalf("items=%v → %s/%q, want %s/%q", c.items, typ, text, c.typ, c.text)
		}
	}
}

func TestCacheDedupesAndOrdersConversations(t *testing.T) {
	c := New(t.TempDir())
	s := &Session{
		verify: make(chan string, 1), cancel: make(chan struct{}),
		messages: map[string][]Message{}, seen: map[string]bool{},
		context: map[string]string{}, done: make(chan struct{}),
	}
	full := map[string]any{
		"message_type":   float64(msgTypeUser),
		"from_user_id":   "u1",
		"message_id":     float64(7),
		"context_token":  "tok",
		"item_list":      []any{map[string]any{"type": float64(itemText), "text_item": map[string]any{"text": "hi"}}},
		"create_time_ms": float64(1000),
	}
	msg, ok := c.cacheMessage(s, full)
	if !ok || msg.Text != "hi" {
		t.Fatalf("cache = %+v %v", msg, ok)
	}
	// The same message id is deduped.
	if _, ok := c.cacheMessage(s, full); ok {
		t.Fatal("duplicate must be dropped")
	}
	if len(s.chats) != 1 || s.chats[0].ChatID != "u1" {
		t.Fatalf("chats = %+v", s.chats)
	}
	if s.context["u1"] != "tok" {
		t.Fatalf("context = %+v", s.context)
	}
}
