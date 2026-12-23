// [INPUT]: 依赖标准库 bytes、context、crypto/sha256、encoding/json、fmt、io、mime/multipart、net/http、os、path/filepath、strings、time 及同包 Config、asr_providers、tts_providers
// [OUTPUT]: 导出 HealthStatus、TranscribeResult、ChatMessage、ChatRequest、RewriteTip、VocabTip、ChatResult、SpeechResult 及 CheckHealth/TranscribeFile/Chat/Synthesize
// [POS]: voice 包的统一语音与对话客户端。通吃本地 speech.cpp（ASR/TTS）、OpenAI 兼容 API（含 Groq Whisper）、Deepgram 原生 ASR 及 Cartesia/ElevenLabs/Deepgram 原生 TTS API。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package voice

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

var httpClient = &http.Client{Timeout: 120 * time.Second}

// HealthStatus 描述 OpenAI 兼容服务的连通性与已加载模型。
type HealthStatus struct {
	OK      bool     `json:"ok"`
	BaseURL string   `json:"baseURL"`
	Models  []string `json:"models"`
	Message string   `json:"message"`
}

// TranscribeResult 为语音识别输出。
type TranscribeResult struct {
	Text       string `json:"text"`
	AudioPath  string `json:"audioPath"`
	DurationMs int64  `json:"durationMs"`
}

// ChatMessage 表示单轮对话历史。
type ChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// ChatRequest 为对话请求参数。
type ChatRequest struct {
	Messages  []ChatMessage `json:"messages"`
	Lang      string        `json:"lang"`
	MixKorean bool          `json:"mixKorean"`
	Hanja     bool          `json:"hanja"`
}

// RewriteTip 为助手给出的更地道表达建议。
type RewriteTip struct {
	Original string `json:"original"`
	Better   string `json:"better"`
	Note     string `json:"note"`
}

// VocabTip 为本轮新词卡片。
type VocabTip struct {
	Term    string `json:"term"`
	Meaning string `json:"meaning"`
}

// ChatResult 为结构化口语助教回复。
type ChatResult struct {
	Reply       string      `json:"reply"`
	Translation string      `json:"translation"`
	Rewrite     *RewriteTip `json:"rewrite,omitempty"`
	Vocab       []VocabTip  `json:"vocab,omitempty"`
}

// SpeechResult 为 TTS 合成产物信息。
type SpeechResult struct {
	AudioPath  string `json:"audioPath"`
	AudioURI   string `json:"audioURI"`
	DurationMs int64  `json:"durationMs"`
}

func isLocalURL(baseURL string) bool {
	return strings.Contains(baseURL, "127.0.0.1") || strings.Contains(baseURL, "localhost") || strings.Contains(baseURL, "[::1]")
}

func apiError(status int, body []byte) error {
	msg := strings.TrimSpace(string(body))
	if len(msg) > 300 {
		msg = msg[:300]
	}
	return fmt.Errorf("voice: 服务返回 HTTP %d: %s", status, msg)
}

func attachAuth(req *http.Request, key string) {
	if key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
}

// CheckHealth 探测目标服务连通性（Cartesia/ElevenLabs/Deepgram 走原生端点，其余走 OpenAI 兼容 GET /models）。
func CheckHealth(ctx context.Context, rawBaseURL string, apiKey string) HealthStatus {
	base := NormalizeBaseURL(rawBaseURL)
	if base == "" {
		base = DefaultLocalBaseURL
	}
	checkCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()

	if st, handled := checkProviderHealth(checkCtx, base, apiKey); handled {
		return st
	}

	if strings.TrimSpace(apiKey) == "" && strings.Contains(strings.ToLower(base), "groq.com") {
		apiKey = ResolveAPIKey(apiKey, "GROQ_API_KEY")
	}

	req, err := http.NewRequestWithContext(checkCtx, http.MethodGet, base+"/models", nil)
	if err != nil {
		return HealthStatus{OK: false, BaseURL: base, Message: err.Error()}
	}
	attachAuth(req, apiKey)
	resp, err := httpClient.Do(req)
	if err == nil {
		defer resp.Body.Close()
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
		if resp.StatusCode >= 200 && resp.StatusCode < 300 {
			var parsed struct {
				Data []struct {
					ID string `json:"id"`
				} `json:"data"`
			}
			_ = json.Unmarshal(body, &parsed)
			models := make([]string, 0, len(parsed.Data))
			for _, m := range parsed.Data {
				if m.ID != "" {
					models = append(models, m.ID)
				}
			}
			return HealthStatus{
				OK:      true,
				BaseURL: base,
				Models:  models,
				Message: fmt.Sprintf("已连接（%d 个模型）", len(models)),
			}
		}
		return HealthStatus{OK: false, BaseURL: base, Message: apiError(resp.StatusCode, body).Error()}
	}
	return HealthStatus{OK: false, BaseURL: base, Message: "无法连接：" + err.Error()}
}

// TranscribeFile 转写本地 WAV 文件（按服务商自动适配 OpenAI 兼容 / Groq Whisper 与 Deepgram 原生 /listen 协议）。
func TranscribeFile(ctx context.Context, wavPath string, durationMs int64, cfg Config) (TranscribeResult, error) {
	if cfg.AsrMode == ModeLocal {
		if err := EnsureLocalServer(ctx, cfg); err != nil {
			return TranscribeResult{}, err
		}
	}
	base := NormalizeBaseURL(cfg.AsrBaseURL)
	kind := asrKindOpenAI
	if cfg.AsrMode == ModeAPI {
		kind = detectASRProvider(cfg.AsrProviderID, base)
	}
	key := resolveASRAPIKey(kind, cfg.AsrProviderID, base, cfg.AsrAPIKey)
	if cfg.AsrMode == ModeAPI && !isLocalURL(base) && key == "" {
		return TranscribeResult{}, ErrNoAPIKey
	}

	if kind == asrKindDeepgram {
		text, err := transcribeDeepgram(ctx, base, key, cfg.AsrModel, cfg.AsrLanguage, wavPath)
		if err != nil {
			return TranscribeResult{}, err
		}
		return TranscribeResult{
			Text:       text,
			AudioPath:  wavPath,
			DurationMs: durationMs,
		}, nil
	}

	f, err := os.Open(wavPath)
	if err != nil {
		return TranscribeResult{}, fmt.Errorf("voice: 打开录音失败: %w", err)
	}
	defer f.Close()

	var buf bytes.Buffer
	writer := multipart.NewWriter(&buf)
	part, err := writer.CreateFormFile("file", filepath.Base(wavPath))
	if err != nil {
		return TranscribeResult{}, err
	}
	if _, err := io.Copy(part, f); err != nil {
		return TranscribeResult{}, err
	}
	if err := writer.WriteField("model", cfg.AsrModel); err != nil {
		return TranscribeResult{}, err
	}
	_ = writer.WriteField("response_format", "json")
	if lang := strings.TrimSpace(cfg.AsrLanguage); lang != "" && lang != "auto" {
		_ = writer.WriteField("language", lang)
	}
	if err := writer.Close(); err != nil {
		return TranscribeResult{}, err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/audio/transcriptions", &buf)
	if err != nil {
		return TranscribeResult{}, err
	}
	req.Header.Set("Content-Type", writer.FormDataContentType())
	attachAuth(req, key)

	resp, err := httpClient.Do(req)
	if err != nil {
		return TranscribeResult{}, fmt.Errorf("voice: ASR 请求失败（请确认 %s 已启动）: %w", base, err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return TranscribeResult{}, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return TranscribeResult{}, apiError(resp.StatusCode, body)
	}
	var parsed struct {
		Text string `json:"text"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return TranscribeResult{Text: strings.TrimSpace(string(body)), AudioPath: wavPath, DurationMs: durationMs}, nil
	}
	return TranscribeResult{
		Text:       strings.TrimSpace(parsed.Text),
		AudioPath:  wavPath,
		DurationMs: durationMs,
	}, nil
}

func buildSystemPrompt(req ChatRequest) string {
	var b strings.Builder
	b.WriteString("You are Pally, a friendly, concise spoken language partner helping a Chinese learner practice daily conversation. ")
	if req.MixKorean && req.Lang != "en" {
		b.WriteString("Speak mostly in easy, natural English, and naturally weave in 1–2 common Korean words per turn (written in Hangul). ")
	} else if req.Lang == "ko" {
		b.WriteString("Speak in natural, easy daily Korean. ")
	} else {
		b.WriteString("Speak in natural, easy daily English. ")
	}
	if req.Hanja {
		b.WriteString("When you use a Korean Sino-Korean (hanja) word, append its Traditional Chinese characters in parentheses, e.g., 시간 (時間), 운동 (運動). ")
	}
	b.WriteString("Keep replies short (1–3 spoken sentences), warm, and end with an easy follow-up question. ")
	b.WriteString(`Reply ONLY with a strict JSON object (no markdown fences) matching: {"reply":"...","translation":"自然中文翻译","rewrite":{"original":"user phrase if awkward","better":"more natural sentence","note":"short Chinese tip"} or null,"vocab":[{"term":"word","meaning":"English / 中文"}]}.`)
	return b.String()
}

func extractJSONObject(raw string) string {
	s := strings.TrimSpace(raw)
	s = strings.TrimPrefix(s, "```json")
	s = strings.TrimPrefix(s, "```")
	s = strings.TrimSuffix(s, "```")
	s = strings.TrimSpace(s)
	start := strings.IndexByte(s, '{')
	end := strings.LastIndexByte(s, '}')
	if start >= 0 && end > start {
		return s[start : end+1]
	}
	return s
}

// Chat 调用 OpenAI 兼容 POST /chat/completions 生成结构化口语助教回复。
func Chat(ctx context.Context, req ChatRequest, cfg Config) (ChatResult, error) {
	if err := EnsureLocalLLMServer(ctx, cfg); err != nil {
		return ChatResult{}, err
	}
	base := NormalizeBaseURL(cfg.LlmBaseURL)
	key := ResolveAPIKey(cfg.LlmAPIKey, "DASHSCOPE_API_KEY", "OPENAI_API_KEY")
	if cfg.LlmMode != ModeLocal && !isLocalURL(base) && key == "" {
		return ChatResult{}, ErrNoAPIKey
	}

	msgs := make([]ChatMessage, 0, len(req.Messages)+1)
	msgs = append(msgs, ChatMessage{Role: "system", Content: buildSystemPrompt(req)})
	msgs = append(msgs, req.Messages...)

	payload := map[string]any{
		"model":       cfg.LlmModel,
		"messages":    msgs,
		"temperature": 0.7,
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return ChatResult{}, err
	}

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/chat/completions", bytes.NewReader(data))
	if err != nil {
		return ChatResult{}, err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	attachAuth(httpReq, key)

	resp, err := httpClient.Do(httpReq)
	if err != nil {
		return ChatResult{}, fmt.Errorf("voice: 对话 API 请求失败: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return ChatResult{}, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return ChatResult{}, apiError(resp.StatusCode, body)
	}

	var parsed struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil || len(parsed.Choices) == 0 {
		return ChatResult{}, fmt.Errorf("voice: 解析对话响应失败")
	}
	raw := strings.TrimSpace(parsed.Choices[0].Message.Content)
	if raw == "" {
		return ChatResult{}, fmt.Errorf("voice: 对话模型返回空内容")
	}

	var structured ChatResult
	if json.Unmarshal([]byte(extractJSONObject(raw)), &structured) == nil && strings.TrimSpace(structured.Reply) != "" {
		return structured, nil
	}
	return ChatResult{Reply: raw}, nil
}

// Synthesize 合成 WAV 并缓存到本地目录（按服务商自动适配 OpenAI 兼容、Cartesia、ElevenLabs、Deepgram TTS 协议）。
func Synthesize(ctx context.Context, text string, voiceOverride string, speedOverride float64, cfg Config) (SpeechResult, error) {
	text = strings.TrimSpace(text)
	if text == "" {
		return SpeechResult{}, fmt.Errorf("voice: 合成文本为空")
	}
	if cfg.TtsMode == ModeLocal {
		if err := EnsureLocalServer(ctx, cfg); err != nil {
			return SpeechResult{}, err
		}
	}
	base := NormalizeBaseURL(cfg.TtsBaseURL)
	kind := ttsKindOpenAI
	if cfg.TtsMode == ModeAPI {
		kind = detectTTSProvider(cfg.TtsProviderID, base)
	}
	key := resolveTTSAPIKey(kind, cfg.TtsAPIKey)
	if cfg.TtsMode == ModeAPI && !isLocalURL(base) && key == "" {
		return SpeechResult{}, ErrNoAPIKey
	}

	v := strings.TrimSpace(voiceOverride)
	if v == "" {
		v = cfg.TtsVoice
	}
	spd := speedOverride
	if spd <= 0 || spd > 2.0 {
		spd = cfg.TtsSpeed
	}

	ttsDir, err := TTSCacheDir()
	if err != nil {
		return SpeechResult{}, err
	}
	sum := sha256.Sum256([]byte(kind + "|" + base + "|" + cfg.TtsModel + "|" + v + "|" + strconv.FormatFloat(spd, 'f', 2, 64) + "|" + text))
	outPath := filepath.Join(ttsDir, hex.EncodeToString(sum[:12])+".wav")
	if fi, statErr := os.Stat(outPath); statErr == nil && fi.Size() > 44 {
		TouchTTSCacheEntry(outPath)
		return SpeechResult{AudioPath: outPath, AudioURI: "file://" + outPath, DurationMs: AudioDurationMs(outPath)}, nil
	}

	var audioBytes []byte
	switch kind {
	case ttsKindCartesia:
		audioBytes, err = synthesizeCartesia(ctx, base, key, cfg.TtsModel, v, text, spd)
	case ttsKindElevenLabs:
		audioBytes, err = synthesizeElevenLabs(ctx, base, key, cfg.TtsModel, v, text, spd)
	case ttsKindDeepgram:
		audioBytes, err = synthesizeDeepgram(ctx, base, key, cfg.TtsModel, text)
	default:
		payload := map[string]any{
			"model":           cfg.TtsModel,
			"input":           text,
			"voice":           v,
			"response_format": "wav",
		}
		if cfg.TtsMode == ModeAPI {
			payload["speed"] = spd
		}
		var data []byte
		data, err = json.Marshal(payload)
		if err != nil {
			return SpeechResult{}, err
		}
		var req *http.Request
		req, err = http.NewRequestWithContext(ctx, http.MethodPost, base+"/audio/speech", bytes.NewReader(data))
		if err != nil {
			return SpeechResult{}, err
		}
		req.Header.Set("Content-Type", "application/json")
		attachAuth(req, key)
		var resp *http.Response
		resp, err = httpClient.Do(req)
		if err != nil {
			return SpeechResult{}, fmt.Errorf("voice: TTS 请求失败（请确认 %s 已启动）: %w", base, err)
		}
		defer resp.Body.Close()
		audioBytes, err = io.ReadAll(io.LimitReader(resp.Body, 32<<20))
		if err != nil {
			return SpeechResult{}, err
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return SpeechResult{}, apiError(resp.StatusCode, audioBytes)
		}
	}
	if err != nil {
		return SpeechResult{}, err
	}
	if len(audioBytes) <= 44 {
		return SpeechResult{}, fmt.Errorf("voice: TTS 返回音频异常（%d 字节）", len(audioBytes))
	}

	tmp := outPath + ".tmp"
	if err := os.WriteFile(tmp, audioBytes, 0o600); err != nil {
		return SpeechResult{}, err
	}
	if err := os.Rename(tmp, outPath); err != nil {
		_ = os.Remove(tmp)
		return SpeechResult{}, err
	}
	PruneTTSCacheAsync(cfg.TtsCacheMaxMB)
	return SpeechResult{AudioPath: outPath, AudioURI: "file://" + outPath, DurationMs: WAVDurationMs(audioBytes)}, nil
}
