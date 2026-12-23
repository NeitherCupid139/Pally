// [INPUT]: 依赖标准库 bytes、context、encoding/binary、encoding/json、fmt、io、net/http、net/url、strings 及同包 Config/HealthStatus/apiError/httpClient
// [OUTPUT]: 导出 Cartesia、ElevenLabs、Deepgram TTS 原生协议适配与健康检查辅助函数
// [POS]: voice 包的第三方非 OpenAI 兼容 TTS 服务商适配层，由 openai_client.go 的 Synthesize 与 CheckHealth 按服务商/域名分派调用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package voice

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
)

const (
	ttsKindOpenAI     = "openai"
	ttsKindCartesia   = "cartesia"
	ttsKindElevenLabs = "elevenlabs"
	ttsKindDeepgram   = "deepgram"

	cartesiaAPIVersion       = "2026-08-14"
	defaultCartesiaModel     = "sonic-3"
	defaultCartesiaVoiceID   = "f786b574-daa5-4673-aa0c-cbe3e8534c02" // Katie
	defaultElevenLabsModel   = "eleven_flash_v2_5"
	defaultElevenLabsVoiceID = "JBFqnCBsd6RMkjVDRZzb" // George
	defaultDeepgramModel     = "aura-2-thalia-en"
)

func detectTTSProvider(providerID string, baseURL string) string {
	id := strings.ToLower(strings.TrimSpace(providerID))
	u := strings.ToLower(strings.TrimSpace(baseURL))
	switch {
	case id == ttsKindCartesia || strings.Contains(u, "cartesia.ai"):
		return ttsKindCartesia
	case id == ttsKindElevenLabs || strings.Contains(u, "elevenlabs.io"):
		return ttsKindElevenLabs
	case id == ttsKindDeepgram || strings.Contains(u, "deepgram.com"):
		return ttsKindDeepgram
	default:
		return ttsKindOpenAI
	}
}

func resolveTTSAPIKey(kind string, explicit string) string {
	switch kind {
	case ttsKindCartesia:
		return ResolveAPIKey(explicit, "CARTESIA_API_KEY")
	case ttsKindElevenLabs:
		return ResolveAPIKey(explicit, "ELEVENLABS_API_KEY", "XI_API_KEY")
	case ttsKindDeepgram:
		return ResolveAPIKey(explicit, "DEEPGRAM_API_KEY")
	default:
		return ResolveAPIKey(explicit, "DASHSCOPE_API_KEY", "OPENAI_API_KEY")
	}
}

func clampFloat(v, minV, maxV float64) float64 {
	if v < minV {
		return minV
	}
	if v > maxV {
		return maxV
	}
	return v
}

func isUUIDLike(s string) bool {
	if len(s) != 36 {
		return false
	}
	for i, c := range s {
		if i == 8 || i == 13 || i == 18 || i == 23 {
			if c != '-' {
				return false
			}
			continue
		}
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F')) {
			return false
		}
	}
	return true
}

func isElevenLabsVoiceID(s string) bool {
	if len(s) < 15 {
		return false
	}
	for _, c := range s {
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_' || c == '-') {
			return false
		}
	}
	return true
}

// wrapPCM16ToWAV 将 16-bit 单声道 PCM 原始字节封装为标准 44 字节 RIFF/WAVE 头。
func wrapPCM16ToWAV(pcm []byte, sampleRate int) []byte {
	if len(pcm) >= 12 && bytes.Equal(pcm[:4], []byte("RIFF")) && bytes.Equal(pcm[8:12], []byte("WAVE")) {
		return pcm
	}
	const (
		numChannels   = 1
		bitsPerSample = 16
	)
	byteRate := uint32(sampleRate * numChannels * bitsPerSample / 8)
	blockAlign := uint16(numChannels * bitsPerSample / 8)
	dataLen := uint32(len(pcm))
	out := make([]byte, 44+len(pcm))
	copy(out[0:4], "RIFF")
	binary.LittleEndian.PutUint32(out[4:8], 36+dataLen)
	copy(out[8:12], "WAVE")
	copy(out[12:16], "fmt ")
	binary.LittleEndian.PutUint32(out[16:20], 16)
	binary.LittleEndian.PutUint16(out[20:22], 1) // PCM
	binary.LittleEndian.PutUint16(out[22:24], numChannels)
	binary.LittleEndian.PutUint32(out[24:28], uint32(sampleRate))
	binary.LittleEndian.PutUint32(out[28:32], byteRate)
	binary.LittleEndian.PutUint16(out[32:34], blockAlign)
	binary.LittleEndian.PutUint16(out[34:36], bitsPerSample)
	copy(out[36:40], "data")
	binary.LittleEndian.PutUint32(out[40:44], dataLen)
	copy(out[44:], pcm)
	return out
}

// synthesizeCartesia 调用 Cartesia POST /tts/bytes 返回 24kHz WAV 音频。
func synthesizeCartesia(ctx context.Context, base, key, model, voiceID, text string, speed float64) ([]byte, error) {
	endpoint := strings.TrimSuffix(base, "/v1") + "/tts/bytes"
	m := strings.TrimSpace(model)
	if m == "" {
		m = defaultCartesiaModel
	}
	vid := strings.TrimSpace(voiceID)
	if !isUUIDLike(vid) {
		vid = defaultCartesiaVoiceID
	}

	payload := map[string]any{
		"model_id":   m,
		"transcript": text,
		"voice": map[string]any{
			"mode": "id",
			"id":   vid,
		},
		"output_format": map[string]any{
			"container":   "wav",
			"encoding":    "pcm_s16le",
			"sample_rate": 24000,
		},
	}
	if strings.HasPrefix(strings.ToLower(m), "sonic-3") {
		payload["generation_config"] = map[string]any{
			"speed": clampFloat(speed, 0.6, 1.5),
		}
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Cartesia-Version", cartesiaAPIVersion)
	if key != "" {
		req.Header.Set("X-API-Key", key)
	}

	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("voice: Cartesia TTS 请求失败: %w", err)
	}
	defer resp.Body.Close()

	audioBytes, err := io.ReadAll(io.LimitReader(resp.Body, 32<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, apiError(resp.StatusCode, audioBytes)
	}
	return audioBytes, nil
}

// synthesizeElevenLabs 调用 ElevenLabs POST /text-to-speech/{voice_id} 返回 24kHz WAV 音频。
func synthesizeElevenLabs(ctx context.Context, base, key, model, voiceID, text string, speed float64) ([]byte, error) {
	m := strings.TrimSpace(model)
	if m == "" {
		m = defaultElevenLabsModel
	}
	vid := strings.TrimSpace(voiceID)
	if !isElevenLabsVoiceID(vid) {
		vid = defaultElevenLabsVoiceID
	}

	endpoint := fmt.Sprintf("%s/text-to-speech/%s?output_format=wav_24000", base, url.PathEscape(vid))
	payload := map[string]any{
		"text":     text,
		"model_id": m,
		"voice_settings": map[string]any{
			"speed": clampFloat(speed, 0.7, 1.2),
		},
	}
	data, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "audio/wav")
	if key != "" {
		req.Header.Set("xi-api-key", key)
	}

	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("voice: ElevenLabs TTS 请求失败: %w", err)
	}
	defer resp.Body.Close()

	audioBytes, err := io.ReadAll(io.LimitReader(resp.Body, 32<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, apiError(resp.StatusCode, audioBytes)
	}
	return wrapPCM16ToWAV(audioBytes, 24000), nil
}

// synthesizeDeepgram 调用 Deepgram POST /speak 返回 24kHz WAV 音频（音色由 model 指定）。
func synthesizeDeepgram(ctx context.Context, base, key, model, text string) ([]byte, error) {
	m := strings.TrimSpace(model)
	if m == "" {
		m = defaultDeepgramModel
	}
	endpoint := fmt.Sprintf("%s/speak?model=%s&encoding=linear16&container=wav&sample_rate=24000", base, url.QueryEscape(m))
	data, err := json.Marshal(map[string]string{"text": text})
	if err != nil {
		return nil, err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	if key != "" {
		req.Header.Set("Authorization", "Token "+key)
	}

	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("voice: Deepgram TTS 请求失败: %w", err)
	}
	defer resp.Body.Close()

	audioBytes, err := io.ReadAll(io.LimitReader(resp.Body, 32<<20))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, apiError(resp.StatusCode, audioBytes)
	}
	return audioBytes, nil
}

// checkProviderHealth 对非 OpenAI 兼容的 TTS 服务商（Cartesia / ElevenLabs / Deepgram）执行原生健康检查。
func checkProviderHealth(ctx context.Context, base string, apiKey string) (HealthStatus, bool) {
	kind := detectTTSProvider("", base)
	if kind == ttsKindOpenAI {
		return HealthStatus{}, false
	}

	key := resolveTTSAPIKey(kind, apiKey)
	var reqURL string
	switch kind {
	case ttsKindCartesia:
		reqURL = strings.TrimSuffix(base, "/v1") + "/voices"
	case ttsKindElevenLabs:
		reqURL = base + "/models"
	case ttsKindDeepgram:
		reqURL = base + "/projects"
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return HealthStatus{OK: false, BaseURL: base, Message: err.Error()}, true
	}
	switch kind {
	case ttsKindCartesia:
		req.Header.Set("Cartesia-Version", cartesiaAPIVersion)
		if key != "" {
			req.Header.Set("X-API-Key", key)
		}
	case ttsKindElevenLabs:
		if key != "" {
			req.Header.Set("xi-api-key", key)
		}
	case ttsKindDeepgram:
		if key != "" {
			req.Header.Set("Authorization", "Token "+key)
		}
	}

	resp, err := httpClient.Do(req)
	if err != nil {
		return HealthStatus{OK: false, BaseURL: base, Message: "无法连接：" + err.Error()}, true
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return HealthStatus{OK: false, BaseURL: base, Message: apiError(resp.StatusCode, body).Error()}, true
	}

	switch kind {
	case ttsKindElevenLabs:
		var parsed []struct {
			ModelID string `json:"model_id"`
		}
		_ = json.Unmarshal(body, &parsed)
		models := make([]string, 0, len(parsed))
		for _, m := range parsed {
			if m.ModelID != "" {
				models = append(models, m.ModelID)
			}
		}
		return HealthStatus{
			OK:      true,
			BaseURL: base,
			Models:  models,
			Message: fmt.Sprintf("已连接（%d 个模型）", len(models)),
		}, true
	case ttsKindCartesia:
		return HealthStatus{
			OK:      true,
			BaseURL: base,
			Message: "已连接 Cartesia",
		}, true
	default:
		return HealthStatus{
			OK:      true,
			BaseURL: base,
			Message: "已连接 Deepgram",
		}, true
	}
}
