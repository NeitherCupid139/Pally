package voice

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func withMockTransport(t *testing.T, fn roundTripFunc) {
	t.Helper()
	prev := httpClient
	httpClient = &http.Client{Transport: fn}
	t.Cleanup(func() { httpClient = prev })
}

func fakeWAV(payloadLen int) []byte {
	return wrapPCM16ToWAV(make([]byte, payloadLen), 24000)
}

func TestSynthesizeCartesia(t *testing.T) {
	var gotPath, gotKey, gotVer string
	var gotBody map[string]any
	withMockTransport(t, func(r *http.Request) (*http.Response, error) {
		gotPath = r.URL.Path
		gotKey = r.Header.Get("X-API-Key")
		gotVer = r.Header.Get("Cartesia-Version")
		_ = json.NewDecoder(r.Body).Decode(&gotBody)
		return &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{"Content-Type": []string{"audio/wav"}},
			Body:       io.NopCloser(bytes.NewReader(fakeWAV(128))),
		}, nil
	})

	cfg := DefaultConfig()
	cfg.TtsMode = ModeAPI
	cfg.TtsProviderID = "cartesia"
	cfg.TtsBaseURL = "https://api.cartesia.ai"
	cfg.TtsAPIKey = "test-cartesia-key"
	cfg.TtsModel = "sonic-3"
	cfg.TtsVoice = "sohee" // 非 UUID，应自动回退到默认 Katie UUID
	cfg.TtsSpeed = 1.1

	res, err := Synthesize(context.Background(), "hello cartesia", "", 0, cfg)
	if err != nil {
		t.Fatalf("Synthesize cartesia failed: %v", err)
	}
	defer os.Remove(res.AudioPath)

	if gotPath != "/tts/bytes" {
		t.Fatalf("unexpected path: %s", gotPath)
	}
	if gotKey != "test-cartesia-key" {
		t.Fatalf("unexpected api key header: %s", gotKey)
	}
	if gotVer != cartesiaAPIVersion {
		t.Fatalf("unexpected Cartesia-Version: %s", gotVer)
	}
	if gotBody["model_id"] != "sonic-3" || gotBody["transcript"] != "hello cartesia" {
		t.Fatalf("unexpected payload: %+v", gotBody)
	}
	voiceMap, _ := gotBody["voice"].(map[string]any)
	if voiceMap["id"] != defaultCartesiaVoiceID {
		t.Fatalf("expected fallback voice id %s, got %v", defaultCartesiaVoiceID, voiceMap["id"])
	}
	genCfg, _ := gotBody["generation_config"].(map[string]any)
	if genCfg["speed"] != 1.1 {
		t.Fatalf("expected speed 1.1, got %v", genCfg["speed"])
	}
}

func TestSynthesizeElevenLabs(t *testing.T) {
	var gotPath, gotQuery, gotKey string
	var gotBody map[string]any
	withMockTransport(t, func(r *http.Request) (*http.Response, error) {
		gotPath = r.URL.Path
		gotQuery = r.URL.RawQuery
		gotKey = r.Header.Get("xi-api-key")
		_ = json.NewDecoder(r.Body).Decode(&gotBody)
		// 返回原始 PCM，验证 wrapPCM16ToWAV 自动封装 RIFF/WAVE 头
		return &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{"Content-Type": []string{"application/octet-stream"}},
			Body:       io.NopCloser(bytes.NewReader(make([]byte, 128))),
		}, nil
	})

	cfg := DefaultConfig()
	cfg.TtsMode = ModeAPI
	cfg.TtsProviderID = "elevenlabs"
	cfg.TtsBaseURL = "https://api.elevenlabs.io/v1"
	cfg.TtsAPIKey = "test-el-key"
	cfg.TtsModel = "eleven_flash_v2_5"
	cfg.TtsVoice = "21m00Tcm4TlvDq8ikWAM"
	cfg.TtsSpeed = 1.5 // 超过 1.2，应钳制到 1.2

	res, err := Synthesize(context.Background(), "hello elevenlabs", "", 0, cfg)
	if err != nil {
		t.Fatalf("Synthesize elevenlabs failed: %v", err)
	}
	defer os.Remove(res.AudioPath)

	if gotPath != "/v1/text-to-speech/21m00Tcm4TlvDq8ikWAM" {
		t.Fatalf("unexpected path: %s", gotPath)
	}
	if !strings.Contains(gotQuery, "output_format=wav_24000") {
		t.Fatalf("unexpected query: %s", gotQuery)
	}
	if gotKey != "test-el-key" {
		t.Fatalf("unexpected xi-api-key: %s", gotKey)
	}
	vs, _ := gotBody["voice_settings"].(map[string]any)
	if vs["speed"] != 1.2 {
		t.Fatalf("expected clamped speed 1.2, got %v", vs["speed"])
	}
	data, err := os.ReadFile(res.AudioPath)
	if err != nil || !bytes.HasPrefix(data, []byte("RIFF")) {
		t.Fatalf("expected RIFF WAV output, err=%v", err)
	}
}

func TestSynthesizeDeepgram(t *testing.T) {
	var gotPath, gotQuery, gotAuth string
	var gotBody map[string]string
	withMockTransport(t, func(r *http.Request) (*http.Response, error) {
		gotPath = r.URL.Path
		gotQuery = r.URL.RawQuery
		gotAuth = r.Header.Get("Authorization")
		_ = json.NewDecoder(r.Body).Decode(&gotBody)
		return &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{"Content-Type": []string{"audio/wav"}},
			Body:       io.NopCloser(bytes.NewReader(fakeWAV(128))),
		}, nil
	})

	cfg := DefaultConfig()
	cfg.TtsMode = ModeAPI
	cfg.TtsProviderID = "deepgram"
	cfg.TtsBaseURL = "https://api.deepgram.com/v1"
	cfg.TtsAPIKey = "test-dg-key"
	cfg.TtsModel = "aura-2-thalia-en"

	res, err := Synthesize(context.Background(), "hello deepgram", "", 0, cfg)
	if err != nil {
		t.Fatalf("Synthesize deepgram failed: %v", err)
	}
	defer os.Remove(res.AudioPath)

	if gotPath != "/v1/speak" {
		t.Fatalf("unexpected path: %s", gotPath)
	}
	if !strings.Contains(gotQuery, "model=aura-2-thalia-en") || !strings.Contains(gotQuery, "container=wav") {
		t.Fatalf("unexpected query: %s", gotQuery)
	}
	if gotAuth != "Token test-dg-key" {
		t.Fatalf("unexpected auth header: %s", gotAuth)
	}
	if gotBody["text"] != "hello deepgram" {
		t.Fatalf("unexpected payload: %+v", gotBody)
	}
}

func TestCheckHealthThirdPartyTTS(t *testing.T) {
	withMockTransport(t, func(r *http.Request) (*http.Response, error) {
		switch {
		case r.URL.Host == "api.cartesia.ai" && r.URL.Path == "/voices" && r.Header.Get("X-API-Key") == "ck" && r.Header.Get("Cartesia-Version") == cartesiaAPIVersion:
			return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(`[]`))}, nil
		case r.URL.Host == "api.elevenlabs.io" && r.URL.Path == "/v1/models" && r.Header.Get("xi-api-key") == "ek":
			return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(`[{"model_id":"eleven_flash_v2_5"}]`))}, nil
		case r.URL.Host == "api.deepgram.com" && r.URL.Path == "/v1/projects" && r.Header.Get("Authorization") == "Token dk":
			return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(`{"projects":[]}`))}, nil
		default:
			return &http.Response{StatusCode: http.StatusUnauthorized, Body: io.NopCloser(strings.NewReader("unauthorized"))}, nil
		}
	})

	if st := CheckHealth(context.Background(), "https://api.cartesia.ai", "ck"); !st.OK {
		t.Fatalf("cartesia health check failed: %+v", st)
	}
	if st := CheckHealth(context.Background(), "https://api.elevenlabs.io/v1", "ek"); !st.OK || len(st.Models) != 1 {
		t.Fatalf("elevenlabs health check failed: %+v", st)
	}
	if st := CheckHealth(context.Background(), "https://api.deepgram.com/v1", "dk"); !st.OK {
		t.Fatalf("deepgram health check failed: %+v", st)
	}
}

func TestDetectTTSProvider(t *testing.T) {
	cases := []struct {
		id, url, want string
	}{
		{"cartesia", "https://api.cartesia.ai", ttsKindCartesia},
		{"custom", "https://api.cartesia.ai", ttsKindCartesia},
		{"elevenlabs", "https://api.elevenlabs.io/v1", ttsKindElevenLabs},
		{"custom", "https://api.elevenlabs.io/v1", ttsKindElevenLabs},
		{"deepgram", "https://api.deepgram.com/v1", ttsKindDeepgram},
		{"custom", "https://api.deepgram.com/v1", ttsKindDeepgram},
		{"openai", "https://api.openai.com/v1", ttsKindOpenAI},
	}
	for _, tc := range cases {
		if got := detectTTSProvider(tc.id, tc.url); got != tc.want {
			t.Fatalf("detectTTSProvider(%q, %q) = %q, want %q", tc.id, tc.url, got, tc.want)
		}
	}
}
