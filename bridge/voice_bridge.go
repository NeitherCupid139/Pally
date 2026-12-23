// [INPUT]: 依赖 pally/voice 的配置、服务托管（C1）、实时 VAD（C2）、TTS LRU 缓存（C3）、录音/ASR/对话/TTS 及 nsgo-tsx 的 RegisterFunctions
// [OUTPUT]: 向 TSX 注册 "pally/voice" 原生异步函数集（配置、服务启停与状态、实时 VAD 流、录音+ASR、对话、TTS 合成与缓存统计/清理）
// [POS]: bridge 包的语音与对话桥，与 kubai_bridge.go 并列。带 context.Context 首参的函数在 Go 侧 goroutine 执行并向 TSX 返回 Promise。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package bridge

import (
	"context"

	"pally/voice"

	"github.com/nsgo-dev/nsgo-tsx/pkg/tsx"
)

func init() {
	tsx.RegisterFunctions("pally/voice", map[string]any{
		"getConfig": func() voice.Config {
			return voice.LoadConfig()
		},
		"getConfigPath": func() string {
			p, _ := voice.ConfigPath()
			return p
		},
		"saveConfig": func(cfg voice.Config) error {
			return voice.SaveConfig(cfg)
		},
		"checkHealth": func(ctx context.Context, baseURL string, apiKey string) voice.HealthStatus {
			return voice.CheckHealth(ctx, baseURL, apiKey)
		},
		"getServerStatus": func() voice.ServerStatus {
			return voice.GetServerStatus()
		},
		"startServer": func(ctx context.Context) (voice.ServerStatus, error) {
			return voice.StartServer(ctx, voice.LoadConfig())
		},
		"stopServer": func() {
			voice.StopRealtime()
			voice.StopServer()
		},
		"getLLMServerStatus": func() voice.ServerStatus {
			return voice.GetLLMServerStatus()
		},
		"startLLMServer": func(ctx context.Context) (voice.ServerStatus, error) {
			return voice.StartLLMServer(ctx, voice.LoadConfig())
		},
		"stopLLMServer": func() {
			voice.StopLLMServer()
		},
		"startRealtime": func(ctx context.Context) error {
			return voice.StartRealtime(ctx, voice.LoadConfig())
		},
		"stopRealtime": func() {
			voice.StopRealtime()
		},
		"pollRealtimeEvents": func() []voice.RealtimeEvent {
			return voice.PollRealtimeEvents()
		},
		"getTTSCacheStats": func() voice.TTSCacheStats {
			return voice.GetTTSCacheStats(voice.LoadConfig().TtsCacheMaxMB)
		},
		"clearTTSCache": func() voice.TTSCacheStats {
			return voice.ClearTTSCache(voice.LoadConfig().TtsCacheMaxMB)
		},
		"startRecording": func(ctx context.Context) error {
			cfg := voice.LoadConfig()
			if cfg.AsrMode == voice.ModeLocal {
				go func() {
					_, _ = voice.StartServer(context.Background(), cfg)
				}()
			}
			_ = ctx
			return voice.StartRecording()
		},
		"stopRecordingAndTranscribe": func(ctx context.Context) (voice.TranscribeResult, error) {
			path, durMs, err := voice.StopRecording()
			if err != nil {
				return voice.TranscribeResult{}, err
			}
			return voice.TranscribeFile(ctx, path, durMs, voice.LoadConfig())
		},
		"cancelRecording": func() {
			voice.CancelRecording()
		},
		"chat": func(ctx context.Context, req voice.ChatRequest) (voice.ChatResult, error) {
			return voice.Chat(ctx, req, voice.LoadConfig())
		},
		"synthesize": func(ctx context.Context, text string, voiceName string, speed float64) (voice.SpeechResult, error) {
			return voice.Synthesize(ctx, text, voiceName, speed, voice.LoadConfig())
		},
		"playAudio": func(ctx context.Context, pathOrURI string, rate float64) error {
			return voice.PlayAudio(ctx, pathOrURI, rate)
		},
		"stopAudio": func() {
			voice.StopAudio()
		},
	})
}
