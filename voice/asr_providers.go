// [INPUT]: 依赖标准库 context、encoding/json、fmt、io、net/http、net/url、os、strings 及同包 ResolveAPIKey/apiError/httpClient
// [OUTPUT]: 导出 Deepgram ASR 原生协议适配（POST /listen）与 ASR 服务商探测/密钥解析辅助函数
// [POS]: voice 包的非 OpenAI 兼容 ASR 服务商适配层，由 openai_client.go 的 TranscribeFile 按服务商/域名分派调用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package voice

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
)

const (
	asrKindOpenAI           = "openai"
	asrKindDeepgram         = "deepgram"
	defaultDeepgramASRModel = "nova-3"
)

func detectASRProvider(providerID string, baseURL string) string {
	id := strings.ToLower(strings.TrimSpace(providerID))
	u := strings.ToLower(strings.TrimSpace(baseURL))
	if id == asrKindDeepgram || strings.Contains(u, "deepgram.com") {
		return asrKindDeepgram
	}
	return asrKindOpenAI
}

func resolveASRAPIKey(kind string, providerID string, baseURL string, explicit string) string {
	if kind == asrKindDeepgram {
		return ResolveAPIKey(explicit, "DEEPGRAM_API_KEY")
	}
	id := strings.ToLower(strings.TrimSpace(providerID))
	u := strings.ToLower(strings.TrimSpace(baseURL))
	if id == "groq" || strings.Contains(u, "groq.com") {
		return ResolveAPIKey(explicit, "GROQ_API_KEY", "OPENAI_API_KEY")
	}
	return ResolveAPIKey(explicit, "DASHSCOPE_API_KEY", "OPENAI_API_KEY", "GROQ_API_KEY")
}

// transcribeDeepgram 调用 Deepgram 原生 POST /listen（原始 WAV 二进制 + Token 鉴权），支持 Nova-3 多语混说。
func transcribeDeepgram(ctx context.Context, base, key, model, language, wavPath string) (string, error) {
	m := strings.TrimSpace(model)
	if m == "" {
		m = defaultDeepgramASRModel
	}

	q := url.Values{}
	q.Set("model", m)
	q.Set("smart_format", "true")
	lang := strings.TrimSpace(language)
	if lang != "" && lang != "auto" {
		q.Set("language", lang)
	} else if strings.HasPrefix(strings.ToLower(m), "nova-3") {
		q.Set("language", "multi")
	} else {
		q.Set("detect_language", "true")
	}

	f, err := os.Open(wavPath)
	if err != nil {
		return "", fmt.Errorf("voice: 打开录音失败: %w", err)
	}
	defer f.Close()

	endpoint := base + "/listen?" + q.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, f)
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "audio/wav")
	if key != "" {
		req.Header.Set("Authorization", "Token "+key)
	}

	resp, err := httpClient.Do(req)
	if err != nil {
		return "", fmt.Errorf("voice: Deepgram ASR 请求失败: %w", err)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return "", err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", apiError(resp.StatusCode, body)
	}

	var parsed struct {
		Results struct {
			Channels []struct {
				Alternatives []struct {
					Transcript string `json:"transcript"`
				} `json:"alternatives"`
			} `json:"channels"`
		} `json:"results"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return "", fmt.Errorf("voice: 解析 Deepgram ASR 响应失败: %w", err)
	}
	if len(parsed.Results.Channels) > 0 && len(parsed.Results.Channels[0].Alternatives) > 0 {
		return strings.TrimSpace(parsed.Results.Channels[0].Alternatives[0].Transcript), nil
	}
	return "", nil
}
