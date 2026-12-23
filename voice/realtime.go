// [INPUT]: 依赖 github.com/coder/websocket、github.com/nsgo-dev/nsgo/microphone、标准库 context/encoding/base64/encoding/binary/encoding/json/fmt/net/url/strings/sync/time 及同包 Config/EnsureLocalServer
// [OUTPUT]: 导出 RealtimeEvent、StartRealtime、StopRealtime、IsRealtimeActive 与 PollRealtimeEvents
// [POS]: voice 包的实时流式语音会话层。通过 speech.cpp /v1/realtime + Silero VAD（24kHz PCM）实现自然轮替、流式字幕增量与随时打断（Barge-in），事件经内存队列供 TSX 按需拉取。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package voice

import (
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"
	"github.com/nsgo-dev/nsgo/microphone"
)

const realtimeSampleRate = 24000

// RealtimeEvent 为传递给 TSX 的实时语音事件。
type RealtimeEvent struct {
	Type    string `json:"type"` // speech_started | speech_stopped | delta | completed | error | closed
	Text    string `json:"text"`
	ItemID  string `json:"itemID"`
	Message string `json:"message"`
}

var (
	rtMu     sync.Mutex
	rtActive bool
	rtCancel context.CancelFunc
	rtMic    *microphone.Stream
	rtConn   *websocket.Conn
	rtEvents []RealtimeEvent
)

func pushEvent(ev RealtimeEvent) {
	rtMu.Lock()
	if len(rtEvents) > 128 {
		rtEvents = rtEvents[len(rtEvents)-128:]
	}
	rtEvents = append(rtEvents, ev)
	rtMu.Unlock()
}

// PollRealtimeEvents 取出并清空缓冲的实时事件队列。
func PollRealtimeEvents() []RealtimeEvent {
	rtMu.Lock()
	if len(rtEvents) == 0 {
		rtMu.Unlock()
		return []RealtimeEvent{}
	}
	out := make([]RealtimeEvent, len(rtEvents))
	copy(out, rtEvents)
	rtEvents = rtEvents[:0]
	rtMu.Unlock()
	return out
}

// IsRealtimeActive 返回实时 VAD 会话是否运行中。
func IsRealtimeActive() bool {
	rtMu.Lock()
	defer rtMu.Unlock()
	return rtActive
}

func realtimeWSURL(cfg Config) (string, error) {
	base := LocalSpeechBaseURL(cfg)
	if cfg.AsrMode == ModeAPI {
		base = NormalizeBaseURL(cfg.AsrBaseURL)
	}
	u, err := url.Parse(base)
	if err != nil {
		return "", err
	}
	if u.Scheme == "https" {
		u.Scheme = "wss"
	} else {
		u.Scheme = "ws"
	}
	u.Path = strings.TrimRight(u.Path, "/") + "/realtime"
	return u.String(), nil
}

func pcm16ToBase64(samples []int16) string {
	buf := make([]byte, len(samples)*2)
	for i, s := range samples {
		binary.LittleEndian.PutUint16(buf[i*2:], uint16(s))
	}
	return base64.StdEncoding.EncodeToString(buf)
}

// StartRealtime 确保本地 speech.cpp 就绪，建立 /v1/realtime（server_vad）并开始 24kHz 麦克风流式采集。
func StartRealtime(ctx context.Context, cfg Config) error {
	StopRealtime()

	if cfg.AsrMode == ModeLocal {
		if err := EnsureLocalServer(ctx, cfg); err != nil {
			return err
		}
	}

	wsURL, err := realtimeWSURL(cfg)
	if err != nil {
		return fmt.Errorf("voice: 无效的实时语音地址: %w", err)
	}

	sessionCtx, cancel := context.WithCancel(context.Background())
	dialCtx, dialCancel := context.WithTimeout(ctx, 10*time.Second)
	defer dialCancel()

	opts := &websocket.DialOptions{}
	if key := ResolveAPIKey(cfg.AsrAPIKey, "DASHSCOPE_API_KEY", "OPENAI_API_KEY"); cfg.AsrMode == ModeAPI && key != "" {
		opts.HTTPHeader = map[string][]string{"Authorization": {"Bearer " + key}}
	}

	conn, _, err := websocket.Dial(dialCtx, wsURL, opts)
	if err != nil {
		cancel()
		return fmt.Errorf("voice: 连接 /v1/realtime 失败: %w", err)
	}
	conn.SetReadLimit(4 << 20)

	lang := strings.TrimSpace(cfg.AsrLanguage)
	if lang == "" {
		lang = "auto"
	}
	silenceMs := cfg.VadSilenceMs
	if silenceMs < 200 {
		silenceMs = DefaultVADSilenceMs
	}
	updatePayload := map[string]any{
		"type": "session.update",
		"session": map[string]any{
			"type": "transcription",
			"audio": map[string]any{
				"input": map[string]any{
					"format": map[string]any{
						"type": "audio/pcm",
						"rate": realtimeSampleRate,
					},
					"transcription": map[string]any{
						"language": lang,
					},
					"turn_detection": map[string]any{
						"type":                "server_vad",
						"threshold":           0.5,
						"prefix_padding_ms":   300,
						"silence_duration_ms": silenceMs,
					},
				},
			},
		},
	}
	updateBytes, _ := json.Marshal(updatePayload)
	if err := conn.Write(dialCtx, websocket.MessageText, updateBytes); err != nil {
		_ = conn.Close(websocket.StatusInternalError, "session.update failed")
		cancel()
		return fmt.Errorf("voice: 配置实时 VAD 会话失败: %w", err)
	}

	sendCh := make(chan string, 64)
	mic, err := microphone.Capture(realtimeSampleRate, func(samples []int16) {
		if len(samples) == 0 {
			return
		}
		b64 := pcm16ToBase64(samples)
		select {
		case sendCh <- b64:
		default:
			// 队列满时丢弃旧帧，保持低延迟
		}
	})
	if err != nil {
		_ = conn.Close(websocket.StatusNormalClosure, "mic unavailable")
		cancel()
		return fmt.Errorf("voice: 开启实时麦克风采集失败: %w", err)
	}

	rtMu.Lock()
	rtActive = true
	rtCancel = cancel
	rtMic = mic
	rtConn = conn
	rtEvents = rtEvents[:0]
	rtMu.Unlock()

	// 发送协程：将 24kHz PCM 分块推送至 /v1/realtime
	go func() {
		for {
			select {
			case <-sessionCtx.Done():
				return
			case b64 := <-sendCh:
				msg, _ := json.Marshal(map[string]any{
					"type":  "input_audio_buffer.append",
					"audio": b64,
				})
				wCtx, wCancel := context.WithTimeout(sessionCtx, 2*time.Second)
				err := conn.Write(wCtx, websocket.MessageText, msg)
				wCancel()
				if err != nil {
					return
				}
			}
		}
	}()

	// 接收协程：解析 Silero VAD 与增量转写事件
	go func() {
		defer func() {
			if sessionCtx.Err() == nil {
				pushEvent(RealtimeEvent{Type: "closed"})
			}
			StopRealtime()
		}()
		for {
			_, data, err := conn.Read(sessionCtx)
			if err != nil {
				if sessionCtx.Err() == nil {
					pushEvent(RealtimeEvent{Type: "error", Message: err.Error()})
				}
				return
			}
			var ev struct {
				Type       string `json:"type"`
				ItemID     string `json:"item_id"`
				Delta      string `json:"delta"`
				Transcript string `json:"transcript"`
				Error      *struct {
					Message string `json:"message"`
				} `json:"error"`
			}
			if json.Unmarshal(data, &ev) != nil {
				continue
			}
			switch ev.Type {
			case "input_audio_buffer.speech_started":
				pushEvent(RealtimeEvent{Type: "speech_started", ItemID: ev.ItemID})
			case "input_audio_buffer.speech_stopped":
				pushEvent(RealtimeEvent{Type: "speech_stopped", ItemID: ev.ItemID})
			case "conversation.item.input_audio_transcription.delta":
				if ev.Delta != "" {
					pushEvent(RealtimeEvent{Type: "delta", ItemID: ev.ItemID, Text: ev.Delta})
				}
			case "conversation.item.input_audio_transcription.completed":
				text := strings.TrimSpace(ev.Transcript)
				if text != "" {
					pushEvent(RealtimeEvent{Type: "completed", ItemID: ev.ItemID, Text: text})
				}
			case "conversation.item.input_audio_transcription.failed", "error":
				msg := "实时语音识别错误"
				if ev.Error != nil && ev.Error.Message != "" {
					msg = ev.Error.Message
				}
				pushEvent(RealtimeEvent{Type: "error", Message: msg})
			}
		}
	}()

	return nil
}

// StopRealtime 停止麦克风流式采集并关闭 /v1/realtime 连接。
func StopRealtime() {
	rtMu.Lock()
	active := rtActive
	cancel := rtCancel
	mic := rtMic
	conn := rtConn
	rtActive = false
	rtCancel = nil
	rtMic = nil
	rtConn = nil
	rtMu.Unlock()

	if !active && cancel == nil && mic == nil && conn == nil {
		return
	}
	if cancel != nil {
		cancel()
	}
	if mic != nil {
		mic.Stop()
	}
	if conn != nil {
		_ = conn.Close(websocket.StatusNormalClosure, "client stopped")
	}
}
