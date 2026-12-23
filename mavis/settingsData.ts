// [INPUT]: 无外部依赖
// [OUTPUT]: 导出设置页静态常量：ASR/TTS/LLM 本地与在线服务商预设、音色、左侧分类导航、外观选项与搜索索引
// [POS]: mavis/ 的设置页数据层，供 SettingsDialog 与 AISettingsPanel 渲染独立 ASR/TTS/LLM 服务商、预设与跨栏搜索结果。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export const HTTPS = "https://";
export const HTTP = "http://";
export const LOCAL_SPEECH_URL = "http://127.0.0.1:8080/v1";
export const LOCAL_LLM_URL = "http://127.0.0.1:8081/v1";

export type ProviderMode = "local" | "api";

export interface ProviderPreset {
  id: string;
  label: string;
  mode: ProviderMode;
  baseURL: string;
  model: string;
  models: string[];
  requiresKey: boolean;
}

export const LLM_PRESETS: ProviderPreset[] = [
  // 本地 LLM
  {
    id: "llama-server",
    label: "llama-server",
    mode: "local",
    baseURL: LOCAL_LLM_URL,
    model: "qwen3.5-0.8b",
    models: ["qwen3.5-0.8b", "qwen3-4b", "qwen3-8b"],
    requiresKey: false,
  },
  {
    id: "ollama",
    label: "Ollama",
    mode: "local",
    baseURL: `${HTTP}localhost:11434/v1`,
    model: "qwen3:8b",
    models: ["qwen3:8b", "qwen3:4b", "gemma3:4b"],
    requiresKey: false,
  },
  {
    id: "lmstudio",
    label: "LM Studio",
    mode: "local",
    baseURL: `${HTTP}localhost:1234/v1`,
    model: "qwen3-8b",
    models: ["qwen3-8b", "qwen3-4b"],
    requiresKey: false,
  },
  {
    id: "custom-local",
    label: "自定义本地",
    mode: "local",
    baseURL: LOCAL_LLM_URL,
    model: "",
    models: [],
    requiresKey: false,
  },
  // 国内主流在线
  {
    id: "dashscope",
    label: "阿里云百炼",
    mode: "api",
    baseURL: `${HTTPS}dashscope.aliyuncs.com/compatible-mode/v1`,
    model: "qwen-plus",
    models: ["qwen-plus", "qwen-max", "qwen-turbo", "qwen3-235b-a22b"],
    requiresKey: true,
  },
  {
    id: "zhipu",
    label: "智谱",
    mode: "api",
    baseURL: `${HTTPS}open.bigmodel.cn/api/paas/v4`,
    model: "glm-4.5-air",
    models: ["glm-4.5-air", "glm-4.5", "glm-4-flash"],
    requiresKey: true,
  },
  {
    id: "ark",
    label: "火山引擎",
    mode: "api",
    baseURL: `${HTTPS}ark.cn-beijing.volces.com/api/v3`,
    model: "doubao-1-5-pro-32k-250115",
    models: ["doubao-1-5-pro-32k-250115", "doubao-1-5-lite-32k-250115"],
    requiresKey: true,
  },
  {
    id: "moonshot",
    label: "Kimi",
    mode: "api",
    baseURL: `${HTTPS}api.moonshot.cn/v1`,
    model: "kimi-latest",
    models: ["kimi-latest", "moonshot-v1-8k", "moonshot-v1-32k"],
    requiresKey: true,
  },
  {
    id: "stepfun",
    label: "阶跃星辰",
    mode: "api",
    baseURL: `${HTTPS}api.stepfun.com/v1`,
    model: "step-2-mini",
    models: ["step-2-mini", "step-1-8k"],
    requiresKey: true,
  },
  // 国际主流在线
  {
    id: "openai",
    label: "OpenAI",
    mode: "api",
    baseURL: `${HTTPS}api.openai.com/v1`,
    model: "gpt-4.1-mini",
    models: ["gpt-4.1-mini", "gpt-4.1", "gpt-4o-mini", "gpt-4o"],
    requiresKey: true,
  },
  {
    id: "anthropic",
    label: "Anthropic",
    mode: "api",
    baseURL: `${HTTPS}api.anthropic.com/v1`,
    model: "claude-sonnet-4-5",
    models: ["claude-sonnet-4-5", "claude-haiku-4-5", "claude-opus-4-5"],
    requiresKey: true,
  },
  {
    id: "gemini",
    label: "谷歌",
    mode: "api",
    baseURL: `${HTTPS}generativelanguage.googleapis.com/v1beta/openai`,
    model: "gemini-2.5-flash",
    models: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.5-flash-lite"],
    requiresKey: true,
  },
  {
    id: "xai",
    label: "xAI",
    mode: "api",
    baseURL: `${HTTPS}api.x.ai/v1`,
    model: "grok-4",
    models: ["grok-4", "grok-3-mini"],
    requiresKey: true,
  },
  {
    id: "mistral",
    label: "Mistral",
    mode: "api",
    baseURL: `${HTTPS}api.mistral.ai/v1`,
    model: "mistral-small-latest",
    models: ["mistral-small-latest", "mistral-large-latest"],
    requiresKey: true,
  },
  // 聚合与高速推理
  {
    id: "openrouter",
    label: "OpenRouter",
    mode: "api",
    baseURL: `${HTTPS}openrouter.ai/api/v1`,
    model: "google/gemini-2.5-flash",
    models: ["google/gemini-2.5-flash", "openai/gpt-4.1-mini", "anthropic/claude-sonnet-4.5"],
    requiresKey: true,
  },
  {
    id: "siliconflow",
    label: "硅基流动",
    mode: "api",
    baseURL: `${HTTPS}api.siliconflow.cn/v1`,
    model: "Qwen/Qwen3-8B",
    models: ["Qwen/Qwen3-8B", "Qwen/Qwen2.5-7B-Instruct", "deepseek-ai/DeepSeek-V3"],
    requiresKey: true,
  },
  {
    id: "groq",
    label: "Groq",
    mode: "api",
    baseURL: `${HTTPS}api.groq.com/openai/v1`,
    model: "llama-3.3-70b-versatile",
    models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
    requiresKey: true,
  },
  // 自定义在线
  {
    id: "custom",
    label: "自定义",
    mode: "api",
    baseURL: "",
    model: "",
    models: [],
    requiresKey: true,
  },
];

export const ASR_PRESETS: ProviderPreset[] = [
  {
    id: "local-speech",
    label: "speech.cpp（本地）",
    mode: "local",
    baseURL: LOCAL_SPEECH_URL,
    model: "qwen3-asr-0.6b:q6_k",
    models: ["qwen3-asr-0.6b:q6_k", "qwen3-asr-0.6b", "qwen3-asr-1.7b:q6_k"],
    requiresKey: false,
  },
  {
    id: "dashscope",
    label: "阿里云百炼",
    mode: "api",
    baseURL: `${HTTPS}dashscope.aliyuncs.com/compatible-mode/v1`,
    model: "qwen3-asr-flash",
    models: ["qwen3-asr-flash", "paraformer-realtime-v2"],
    requiresKey: true,
  },
  {
    id: "openai",
    label: "OpenAI",
    mode: "api",
    baseURL: `${HTTPS}api.openai.com/v1`,
    model: "gpt-4o-mini-transcribe",
    models: ["gpt-4o-mini-transcribe", "gpt-4o-transcribe", "whisper-1"],
    requiresKey: true,
  },
  {
    id: "deepgram",
    label: "Deepgram",
    mode: "api",
    baseURL: `${HTTPS}api.deepgram.com/v1`,
    model: "nova-3",
    models: ["nova-3", "nova-2", "nova-2-conversationalai", "whisper-large"],
    requiresKey: true,
  },
  {
    id: "groq",
    label: "Groq Whisper",
    mode: "api",
    baseURL: `${HTTPS}api.groq.com/openai/v1`,
    model: "whisper-large-v3-turbo",
    models: ["whisper-large-v3-turbo", "whisper-large-v3"],
    requiresKey: true,
  },
  {
    id: "siliconflow",
    label: "硅基流动",
    mode: "api",
    baseURL: `${HTTPS}api.siliconflow.cn/v1`,
    model: "FunAudioLLM/SenseVoiceSmall",
    models: ["FunAudioLLM/SenseVoiceSmall", "TeleAI/TeleSpeechASR"],
    requiresKey: true,
  },
  {
    id: "custom",
    label: "自定义",
    mode: "api",
    baseURL: "",
    model: "",
    models: [],
    requiresKey: true,
  },
];

export const TTS_PRESETS: ProviderPreset[] = [
  {
    id: "local-speech",
    label: "speech.cpp（本地）",
    mode: "local",
    baseURL: LOCAL_SPEECH_URL,
    model: "qwen3-tts-0.6b",
    models: ["qwen3-tts-0.6b", "qwen3-tts-0.6b:q6_k", "qwen3-tts-1.7b"],
    requiresKey: false,
  },
  {
    id: "dashscope",
    label: "阿里云百炼",
    mode: "api",
    baseURL: `${HTTPS}dashscope.aliyuncs.com/compatible-mode/v1`,
    model: "qwen3-tts-flash",
    models: ["qwen3-tts-flash", "cosyvoice-v2"],
    requiresKey: true,
  },
  {
    id: "openai",
    label: "OpenAI",
    mode: "api",
    baseURL: `${HTTPS}api.openai.com/v1`,
    model: "gpt-4o-mini-tts",
    models: ["gpt-4o-mini-tts", "tts-1", "tts-1-hd"],
    requiresKey: true,
  },
  {
    id: "siliconflow",
    label: "硅基流动",
    mode: "api",
    baseURL: `${HTTPS}api.siliconflow.cn/v1`,
    model: "FunAudioLLM/CosyVoice2-0.5B",
    models: ["FunAudioLLM/CosyVoice2-0.5B", "fishaudio/fish-speech-1.5"],
    requiresKey: true,
  },
  {
    id: "groq",
    label: "Groq",
    mode: "api",
    baseURL: `${HTTPS}api.groq.com/openai/v1`,
    model: "playai-tts",
    models: ["playai-tts"],
    requiresKey: true,
  },
  {
    id: "cartesia",
    label: "Cartesia",
    mode: "api",
    baseURL: `${HTTPS}api.cartesia.ai`,
    model: "sonic-3",
    models: ["sonic-3", "sonic-2", "sonic-turbo"],
    requiresKey: true,
  },
  {
    id: "elevenlabs",
    label: "ElevenLabs",
    mode: "api",
    baseURL: `${HTTPS}api.elevenlabs.io/v1`,
    model: "eleven_flash_v2_5",
    models: ["eleven_flash_v2_5", "eleven_multilingual_v2", "eleven_turbo_v2_5"],
    requiresKey: true,
  },
  {
    id: "deepgram",
    label: "Deepgram TTS",
    mode: "api",
    baseURL: `${HTTPS}api.deepgram.com/v1`,
    model: "aura-2-thalia-en",
    models: ["aura-2-thalia-en", "aura-2-apollo-en", "aura-2-helena-en", "aura-2-orpheus-en"],
    requiresKey: true,
  },
  {
    id: "custom",
    label: "自定义",
    mode: "api",
    baseURL: "",
    model: "",
    models: [],
    requiresKey: true,
  },
];

export const ASR_LANG_OPTIONS: { value: string; label: string }[] = [
  { value: "auto", label: "自动（推荐混搭）" },
  { value: "en", label: "英语" },
  { value: "ko", label: "韩语" },
  { value: "zh", label: "中文" },
];

export interface VoiceOption {
  id: string;
  label: string;
}

export const VOICES: VoiceOption[] = [
  { id: "sohee", label: "Sohee · 韩/英" },
  { id: "ryan", label: "Ryan · 英语" },
  { id: "serena", label: "Serena · 温暖" },
  { id: "aiden", label: "Aiden · 美式" },
  { id: "vivian", label: "Vivian · 明快" },
];

export const TTS_VOICES_BY_PROVIDER: Record<string, VoiceOption[]> = {
  "local-speech": VOICES,
  dashscope: VOICES,
  openai: [
    { id: "alloy", label: "Alloy · 均衡" },
    { id: "nova", label: "Nova · 明快" },
    { id: "coral", label: "Coral · 温暖" },
    { id: "sage", label: "Sage · 沉稳" },
    { id: "shimmer", label: "Shimmer · 柔和" },
  ],
  cartesia: [
    { id: "f786b574-daa5-4673-aa0c-cbe3e8534c02", label: "Katie · 英语女声" },
    { id: "694f9389-aac1-45b6-b726-9d9369183238", label: "Sarah · 温暖" },
    { id: "e07c00bc-4134-4eae-9ea4-1a55fb45746b", label: "Brooke · 明快" },
    { id: "a0e99841-438c-4a64-b679-ae501e7d6091", label: "Barbershop · 男声" },
  ],
  elevenlabs: [
    { id: "JBFqnCBsd6RMkjVDRZzb", label: "George · 英式" },
    { id: "21m00Tcm4TlvDq8ikWAM", label: "Rachel · 自然" },
    { id: "EXAVITQu4vr4xnSDxMaL", label: "Sarah · 柔和" },
    { id: "pNInz6obpgDQGcFmaJgB", label: "Adam · 沉稳" },
  ],
  deepgram: [],
};

export function voicesForTTSProvider(providerID?: string): VoiceOption[] {
  if (!providerID) return VOICES;
  if (providerID in TTS_VOICES_BY_PROVIDER) return TTS_VOICES_BY_PROVIDER[providerID];
  return VOICES;
}

export function findPresetById(list: ProviderPreset[], id?: string): ProviderPreset | undefined {
  if (!id) return undefined;
  return list.find((p) => p.id === id);
}

export function findPresetByBaseURL(list: ProviderPreset[], baseURL?: string): ProviderPreset | undefined {
  const clean = (baseURL ?? "").trim().replace(/\/+$/, "");
  if (!clean) return undefined;
  return list.find((p) => p.baseURL && p.baseURL.replace(/\/+$/, "") === clean);
}

export function isLocalBaseURL(baseURL?: string): boolean {
  const u = (baseURL ?? "").trim().toLowerCase();
  return (
    u.startsWith("http://localhost") ||
    u.startsWith("http://127.0.0.1") ||
    u.startsWith("http://[::1]") ||
    u.startsWith("http://0.0.0.0")
  );
}

export type SectionKey = "asr" | "tts" | "ai" | "appearance" | "plugins";

export const SETTINGS_SECTIONS: { key: SectionKey; label: string; icon: string }[] = [
  { key: "asr", label: "语音识别 (ASR)", icon: "mic" },
  { key: "tts", label: "语音合成 (TTS)", icon: "volume" },
  { key: "ai", label: "AI 模型", icon: "sparkles" },
  { key: "appearance", label: "外观", icon: "palette" },
  { key: "plugins", label: "插件・技能", icon: "blocks" },
];

export const THEME_OPTIONS: { value: string; label: string }[] = [
  { value: "light", label: "浅色" },
  { value: "dark", label: "深色" },
];

export interface SearchEntry {
  section: SectionKey;
  sectionLabel: string;
  title: string;
  desc: string;
  keywords: string;
}

export const SEARCH_INDEX: SearchEntry[] = [
  { section: "asr", sectionLabel: "语音识别 (ASR)", title: "ASR 本地 / 在线模式", desc: "独立切换本地 speech.cpp Q6_K 或在线 ASR API（含 Deepgram / Groq Whisper）", keywords: "asr 语音识别 本地 在线 api speech.cpp qwen3 q6 deepgram nova groq whisper" },
  { section: "asr", sectionLabel: "语音识别 (ASR)", title: "VAD 停顿阈值", desc: "Silero VAD 自动断句静音时长与实时打断", keywords: "vad silero 停顿 实时 打断 barge-in silence" },
  { section: "asr", sectionLabel: "语音识别 (ASR)", title: "语音自动转文字", desc: "同步显示转写文本便于回看复习", keywords: "转文字 字幕 transcript" },
  { section: "tts", sectionLabel: "语音合成 (TTS)", title: "TTS 本地 / 在线模式", desc: "独立切换本地 Qwen3-TTS Q8_0 或在线 TTS API（含 Cartesia / ElevenLabs / Deepgram）", keywords: "tts 语音合成 本地 在线 api speech.cpp qwen3 q8 cartesia elevenlabs deepgram" },
  { section: "tts", sectionLabel: "语音合成 (TTS)", title: "助手音色与语速", desc: "Sohee / Ryan / Serena / Aiden / Vivian 与 0.75×–1.25× 语速", keywords: "音色 声音 语速 滑动条 voice speed rate slider" },
  { section: "tts", sectionLabel: "语音合成 (TTS)", title: "TTS 缓存（LRU）", desc: "磁盘缓存上限与一键清理", keywords: "缓存 lru 磁盘 清理 cache wav" },
  { section: "ai", sectionLabel: "AI 模型", title: "本地 / 在线切换", desc: "LLM 支持本地 llama-server / Ollama / LM Studio 与在线 API 随时切换", keywords: "llm 本地 在线 local api llama ollama lmstudio" },
  { section: "ai", sectionLabel: "AI 模型", title: "接口服务商", desc: "按服务商独立隔离保存密钥与模型", keywords: "服务商 供应商 provider openai claude gemini dashscope 百炼 智谱 火山 kimi openrouter 硅基流动 groq" },
  { section: "ai", sectionLabel: "AI 模型", title: "英韩混搭与汉字词注记", desc: "对话教学偏好开关", keywords: "英韩 混搭 韩语 汉字词 繁体 注记 hanja" },
  { section: "appearance", sectionLabel: "外观", title: "外观模式", desc: "浅色 / 深色界面主题", keywords: "外观 主题 浅色 深色 dark light" },
  { section: "plugins", sectionLabel: "插件・技能", title: "插件与技能清单", desc: "查看语音引擎与练习技能状态", keywords: "插件 技能 plugins skills" },
];
