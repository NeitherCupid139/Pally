// [INPUT]: 依赖标准库 encoding/json、os、path/filepath、sync
// [OUTPUT]: 导出 Config、DefaultConfig、LoadConfig、SaveConfig、ResolveAPIKey 与 NormalizeBaseURL
// [POS]: voice 包的配置持久化层。在用户配置目录维护 voice-config.json（权限 0600），默认 ASR 指向本地 Qwen3-ASR-0.6B Q6_K、TTS 指向本地 Qwen3-TTS-0.6B Q8_0，LLM 指向 OpenAI 兼容 API（支持无缝切换任意本地或云端端点）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package voice

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

const (
	// ModeLocal 使用本机 speech.cpp OpenAI 兼容服务。
	ModeLocal = "local"
	// ModeAPI 使用远端或自定义 OpenAI 兼容 API。
	ModeAPI = "api"

	DefaultLocalBaseURL     = "http://127.0.0.1:8080/v1"
	DefaultLocalLLMBaseURL  = "http://127.0.0.1:8081/v1"
	DefaultASRModel         = "qwen3-asr-0.6b:q6_k"
	DefaultTTSModel         = "qwen3-tts-0.6b"
	DefaultTTSVoice         = "sohee"
	DefaultLLMBaseURL       = "https://dashscope.aliyuncs.com/compatible-mode/v1"
	DefaultLLMModel         = "qwen-plus"
	DefaultLLMProviderID    = "dashscope"
	DefaultSpeechProviderID = "dashscope"
	DefaultVADModel         = "silero-vad"
	DefaultVADSilenceMs     = 500
	DefaultTTSCacheMB       = 200
)

// ProviderProfile 保存单个 AI 服务商的独立配置（切换服务商时互不覆盖密钥）。
type ProviderProfile struct {
	BaseURL string `json:"baseURL"`
	APIKey  string `json:"apiKey"`
	Model   string `json:"model"`
}

// Config 定义 Pally 语音识别、对话生成与语音合成的三路独立双模配置。
// 字段采用首词 CamelCase，供 nsgo-tsx lowerCamel 无损映射到 JS 对象。
type Config struct {
	AsrMode       string                     `json:"asrMode"`
	AsrProviderID string                     `json:"asrProviderID"`
	AsrBaseURL    string                     `json:"asrBaseURL"`
	AsrAPIKey     string                     `json:"asrAPIKey"`
	AsrModel      string                     `json:"asrModel"`
	AsrLanguage   string                     `json:"asrLanguage"`
	AsrProviders  map[string]ProviderProfile `json:"asrProviders"`

	TtsMode       string                     `json:"ttsMode"`
	TtsProviderID string                     `json:"ttsProviderID"`
	TtsBaseURL    string                     `json:"ttsBaseURL"`
	TtsAPIKey     string                     `json:"ttsAPIKey"`
	TtsModel      string                     `json:"ttsModel"`
	TtsVoice      string                     `json:"ttsVoice"`
	TtsSpeed      float64                    `json:"ttsSpeed"`
	TtsCacheMaxMB int                        `json:"ttsCacheMaxMB"`
	TtsProviders  map[string]ProviderProfile `json:"ttsProviders"`

	LlmMode       string                     `json:"llmMode"`
	LlmProviderID string                     `json:"llmProviderID"`
	LlmBaseURL    string                     `json:"llmBaseURL"`
	LlmAPIKey     string                     `json:"llmAPIKey"`
	LlmModel      string                     `json:"llmModel"`
	LlmProviders  map[string]ProviderProfile `json:"llmProviders"`

	SpeechBinary string `json:"speechBinary"`
	LlmBinary    string `json:"llmBinary"`
	LlmModelPath string `json:"llmModelPath"`
	VadSilenceMs int    `json:"vadSilenceMs"`

	AutoTranscript bool `json:"autoTranscript"`
	MixKorean      bool `json:"mixKorean"`
	HanjaNotes     bool `json:"hanjaNotes"`
}

var (
	cfgMu     sync.RWMutex
	cfgLoaded bool
	cfgCache  Config
)

// DefaultConfig 返回默认配置：ASR(本地 Q6_K)、TTS(本地 Q8_0)、LLM(在线 API)，三路均可独立切换本地/在线。
func DefaultConfig() Config {
	return Config{
		AsrMode:        ModeLocal,
		AsrProviderID:  DefaultSpeechProviderID,
		AsrBaseURL:     DefaultLocalBaseURL,
		AsrModel:       DefaultASRModel,
		AsrLanguage:    "auto",
		AsrProviders:   map[string]ProviderProfile{},
		TtsMode:        ModeLocal,
		TtsProviderID:  DefaultSpeechProviderID,
		TtsBaseURL:     DefaultLocalBaseURL,
		TtsModel:       DefaultTTSModel,
		TtsVoice:       DefaultTTSVoice,
		TtsSpeed:       0.92,
		TtsCacheMaxMB:  DefaultTTSCacheMB,
		TtsProviders:   map[string]ProviderProfile{},
		LlmMode:        ModeAPI,
		LlmProviderID:  DefaultLLMProviderID,
		LlmBaseURL:     DefaultLLMBaseURL,
		LlmModel:       DefaultLLMModel,
		LlmProviders:   map[string]ProviderProfile{},
		VadSilenceMs:   DefaultVADSilenceMs,
		AutoTranscript: true,
		MixKorean:      true,
		HanjaNotes:     true,
	}
}

// ConfigPath 返回用户语音配置文件路径（voice-config.json）。
func ConfigPath() (string, error) {
	return configPath()
}

func configPath() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "Pally", "voice-config.json"), nil
}

func withDefaults(c Config) Config {
	d := DefaultConfig()
	if c.AsrMode != ModeLocal && c.AsrMode != ModeAPI {
		c.AsrMode = d.AsrMode
	}
	if strings.TrimSpace(c.AsrProviderID) == "" {
		c.AsrProviderID = d.AsrProviderID
	}
	if strings.TrimSpace(c.AsrBaseURL) == "" {
		c.AsrBaseURL = d.AsrBaseURL
	}
	if strings.TrimSpace(c.AsrModel) == "" {
		c.AsrModel = d.AsrModel
	}
	if strings.TrimSpace(c.AsrLanguage) == "" {
		c.AsrLanguage = d.AsrLanguage
	}
	if c.AsrProviders == nil {
		c.AsrProviders = map[string]ProviderProfile{}
	}
	if c.TtsMode != ModeLocal && c.TtsMode != ModeAPI {
		c.TtsMode = d.TtsMode
	}
	if strings.TrimSpace(c.TtsProviderID) == "" {
		c.TtsProviderID = d.TtsProviderID
	}
	if strings.TrimSpace(c.TtsBaseURL) == "" {
		c.TtsBaseURL = d.TtsBaseURL
	}
	if strings.TrimSpace(c.TtsModel) == "" {
		c.TtsModel = d.TtsModel
	}
	if strings.TrimSpace(c.TtsVoice) == "" {
		c.TtsVoice = d.TtsVoice
	}
	if c.TtsSpeed <= 0 || c.TtsSpeed > 2.0 {
		c.TtsSpeed = d.TtsSpeed
	}
	if c.TtsCacheMaxMB <= 0 {
		c.TtsCacheMaxMB = d.TtsCacheMaxMB
	}
	if c.TtsProviders == nil {
		c.TtsProviders = map[string]ProviderProfile{}
	}
	if c.VadSilenceMs < 200 || c.VadSilenceMs > 3000 {
		c.VadSilenceMs = d.VadSilenceMs
	}
	if c.LlmMode != ModeLocal && c.LlmMode != ModeAPI {
		if isLocalURL(c.LlmBaseURL) {
			c.LlmMode = ModeLocal
		} else {
			c.LlmMode = d.LlmMode
		}
	}
	if strings.TrimSpace(c.LlmProviderID) == "" {
		c.LlmProviderID = d.LlmProviderID
	}
	if strings.TrimSpace(c.LlmBaseURL) == "" {
		c.LlmBaseURL = d.LlmBaseURL
	}
	if strings.TrimSpace(c.LlmModel) == "" {
		c.LlmModel = d.LlmModel
	}
	if c.LlmProviders == nil {
		c.LlmProviders = map[string]ProviderProfile{}
	}
	return c
}

// LoadConfig 读取并缓存用户配置；文件不存在时返回默认值。
func LoadConfig() Config {
	cfgMu.RLock()
	if cfgLoaded {
		c := cfgCache
		cfgMu.RUnlock()
		return c
	}
	cfgMu.RUnlock()

	cfgMu.Lock()
	defer cfgMu.Unlock()
	if cfgLoaded {
		return cfgCache
	}
	c := DefaultConfig()
	if p, err := configPath(); err == nil {
		if data, readErr := os.ReadFile(p); readErr == nil {
			var parsed Config
			if json.Unmarshal(data, &parsed) == nil {
				c = withDefaults(parsed)
			}
		}
	}
	cfgCache = c
	cfgLoaded = true
	return c
}

// SaveConfig 补全缺省字段后落盘（0600）并更新内存缓存。
func SaveConfig(c Config) error {
	c = withDefaults(c)
	p, err := configPath()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return err
	}
	data, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	tmp := p + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	if err := os.Rename(tmp, p); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	cfgMu.Lock()
	cfgCache = c
	cfgLoaded = true
	cfgMu.Unlock()
	return nil
}

// NormalizeBaseURL 去除末尾斜杠，确保统一拼接 /audio/... 或 /chat/completions。
func NormalizeBaseURL(raw string) string {
	return strings.TrimRight(strings.TrimSpace(raw), "/")
}

// ResolveAPIKey 优先使用显式配置；为空时回退至常见环境变量。
func ResolveAPIKey(explicit string, envNames ...string) string {
	if k := strings.TrimSpace(explicit); k != "" {
		return k
	}
	for _, name := range envNames {
		if k := strings.TrimSpace(os.Getenv(name)); k != "" {
			return k
		}
	}
	return ""
}

// ErrNoAPIKey 表示远端 API 模式未配置密钥。
var ErrNoAPIKey = errors.New("voice: 未配置 API Key（请在语音设置中填写或设置 DASHSCOPE_API_KEY / OPENAI_API_KEY）")
