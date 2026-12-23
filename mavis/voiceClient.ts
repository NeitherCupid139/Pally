// [INPUT]: 依赖 Go 注册模块 "pally/voice"（bridge/voice_bridge.go）与 nsgo 的 signal
// [OUTPUT]: 导出 VoiceConfig、ServerStatus、RealtimeEvent、TTSCacheStats、服务托管/实时 VAD/录音/ASR/对话/TTS/缓存函数与原生单路音频播放控制
// [POS]: mavis/ 的语音与对话服务客户端层。隔离原生 Go 桥调用与单路音频播放状态，供 MavisApp、VoiceChatStage、SettingsDialog 复用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal } from "nsgo";
import {
  cancelRecording as goCancelRecording,
  chat as goChat,
  checkHealth as goCheckHealth,
  clearTTSCache as goClearTTSCache,
  getConfig as goGetConfig,
  getConfigPath as goGetConfigPath,
  getLLMServerStatus as goGetLLMServerStatus,
  getServerStatus as goGetServerStatus,
  getTTSCacheStats as goGetTTSCacheStats,
  playAudio as goPlayAudio,
  pollRealtimeEvents as goPollRealtimeEvents,
  saveConfig as goSaveConfig,
  startLLMServer as goStartLLMServer,
  startRealtime as goStartRealtime,
  startRecording as goStartRecording,
  startServer as goStartServer,
  stopAudio as goStopAudio,
  stopLLMServer as goStopLLMServer,
  stopRealtime as goStopRealtime,
  stopRecordingAndTranscribe as goStopRecordingAndTranscribe,
  stopServer as goStopServer,
  synthesize as goSynthesize,
} from "pally/voice";

export type ServiceMode = "local" | "api";

export interface ProviderProfile {
  baseURL: string;
  apiKey: string;
  model: string;
}

export interface VoiceConfig {
  asrMode: ServiceMode;
  asrProviderID: string;
  asrBaseURL: string;
  asrAPIKey: string;
  asrModel: string;
  asrLanguage: string;
  asrProviders: Record<string, ProviderProfile>;

  ttsMode: ServiceMode;
  ttsProviderID: string;
  ttsBaseURL: string;
  ttsAPIKey: string;
  ttsModel: string;
  ttsVoice: string;
  ttsSpeed: number;
  ttsCacheMaxMB: number;
  ttsProviders: Record<string, ProviderProfile>;

  llmMode: ServiceMode;
  llmProviderID: string;
  llmBaseURL: string;
  llmAPIKey: string;
  llmModel: string;
  llmProviders: Record<string, ProviderProfile>;

  speechBinary: string;
  llmBinary: string;
  llmModelPath: string;
  vadSilenceMs: number;

  autoTranscript: boolean;
  mixKorean: boolean;
  hanjaNotes: boolean;
}

export interface HealthStatus {
  ok: boolean;
  baseURL: string;
  models: string[];
  message: string;
}

export interface ServerStatus {
  state: "stopped" | "starting" | "running" | "restarting" | "external" | "error";
  managed: boolean;
  pid: number;
  baseURL: string;
  models: string[];
  restarts: number;
  message: string;
}

export interface RealtimeEvent {
  type: "speech_started" | "speech_stopped" | "delta" | "completed" | "error" | "closed";
  text: string;
  itemID: string;
  message: string;
}

export interface TTSCacheStats {
  files: number;
  bytes: number;
  maxBytes: number;
  directory: string;
}

export interface TranscribeResult {
  text: string;
  audioPath: string;
  durationMs: number;
}

export interface ChatMessageInput {
  role: "user" | "assistant" | "system";
  content: string;
}

export interface ChatRequest {
  messages: ChatMessageInput[];
  lang: string;
  mixKorean: boolean;
  hanja: boolean;
}

export interface ChatResult {
  reply: string;
  translation: string;
  rewrite?: {
    original: string;
    better: string;
    note: string;
  };
  vocab?: {
    term: string;
    meaning: string;
  }[];
}

export interface SpeechResult {
  audioPath: string;
  audioURI: string;
  durationMs?: number;
}

export const DEFAULT_VOICE_CONFIG: VoiceConfig = {
  asrMode: "local",
  asrProviderID: "dashscope",
  asrBaseURL: "http://127.0.0.1:8080/v1",
  asrAPIKey: "",
  asrModel: "qwen3-asr-0.6b:q6_k",
  asrLanguage: "auto",
  asrProviders: {},
  ttsMode: "local",
  ttsProviderID: "dashscope",
  ttsBaseURL: "http://127.0.0.1:8080/v1",
  ttsAPIKey: "",
  ttsModel: "qwen3-tts-0.6b",
  ttsVoice: "sohee",
  ttsSpeed: 0.92,
  ttsCacheMaxMB: 200,
  ttsProviders: {},
  llmMode: "api",
  llmProviderID: "dashscope",
  llmBaseURL: "https://dashscope.aliyuncs.com/compatible-mode/v1",
  llmAPIKey: "",
  llmModel: "qwen-plus",
  llmProviders: {},
  speechBinary: "",
  llmBinary: "",
  llmModelPath: "",
  vadSilenceMs: 500,
  autoTranscript: true,
  mixKorean: true,
  hanjaNotes: true,
};

export function loadVoiceConfig(): VoiceConfig {
  try {
    const raw = goGetConfig();
    return {
      ...DEFAULT_VOICE_CONFIG,
      ...raw,
      asrProviders: raw.asrProviders ?? {},
      ttsProviders: raw.ttsProviders ?? {},
      llmProviders: raw.llmProviders ?? {},
    };
  } catch {
    return DEFAULT_VOICE_CONFIG;
  }
}

export function getVoiceConfigPath(): string {
  try {
    return goGetConfigPath();
  } catch {
    return "~/Library/Application Support/Pally/voice-config.json";
  }
}

export function saveVoiceConfig(cfg: VoiceConfig): void {
  goSaveConfig(cfg);
}

export function checkServiceHealth(baseURL: string, apiKey: string): Promise<HealthStatus> {
  return goCheckHealth(baseURL, apiKey);
}

export function getServerStatus(): ServerStatus {
  try {
    return goGetServerStatus();
  } catch {
    return {
      state: "stopped",
      managed: false,
      pid: 0,
      baseURL: "http://127.0.0.1:8080/v1",
      models: [],
      restarts: 0,
      message: "未知状态",
    };
  }
}

export function startLocalServer(): Promise<ServerStatus> {
  return goStartServer();
}

export function stopLocalServer(): void {
  try {
    goStopServer();
  } catch {
    // 忽略停止错误
  }
}

export function getLLMServerStatus(): ServerStatus {
  try {
    return goGetLLMServerStatus();
  } catch {
    return {
      state: "stopped",
      managed: false,
      pid: 0,
      baseURL: "http://127.0.0.1:8081/v1",
      models: [],
      restarts: 0,
      message: "未知状态",
    };
  }
}

export function startLocalLLMServer(): Promise<ServerStatus> {
  return goStartLLMServer();
}

export function stopLocalLLMServer(): void {
  try {
    goStopLLMServer();
  } catch {
    // 忽略停止错误
  }
}

export function startRealtimeSession(): Promise<void> {
  return goStartRealtime();
}

export function stopRealtimeSession(): void {
  try {
    goStopRealtime();
  } catch {
    // 忽略停止错误
  }
}

export function pollRealtimeEvents(): RealtimeEvent[] {
  try {
    return goPollRealtimeEvents() ?? [];
  } catch {
    return [];
  }
}

export function getTTSCacheStats(): TTSCacheStats {
  try {
    return goGetTTSCacheStats();
  } catch {
    return { files: 0, bytes: 0, maxBytes: 200 * 1024 * 1024, directory: "" };
  }
}

export function clearTTSCache(): TTSCacheStats {
  try {
    return goClearTTSCache();
  } catch {
    return { files: 0, bytes: 0, maxBytes: 200 * 1024 * 1024, directory: "" };
  }
}

export function startRecording(): Promise<void> {
  return goStartRecording();
}

export function stopRecordingAndTranscribe(): Promise<TranscribeResult> {
  return goStopRecordingAndTranscribe();
}

export function cancelRecording(): void {
  try {
    goCancelRecording();
  } catch {
    // 忽略取消时的空状态错误
  }
}

export function sendChat(req: ChatRequest): Promise<ChatResult> {
  return goChat(req);
}

export function synthesizeSpeech(text: string, voice?: string, speed?: number): Promise<SpeechResult> {
  return goSynthesize(text, voice ?? "", speed ?? 0);
}

export function formatDurationMs(ms: number): string {
  const totalSec = Math.max(1, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function errMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

let playToken = 0;

export const activeAudioId = signal<string | null>(null);
export const synthesizingAudioId = signal<string | null>(null);

export function stopAudioPlayback(): void {
  playToken++;
  try {
    goStopAudio();
  } catch {
    // 忽略无活跃播放时的停止错误
  }
  activeAudioId.set(null);
}

export async function playAudioURI(
  id: string,
  uri: string,
  opts?: { rate?: number; onEnded?: () => void },
): Promise<void> {
  stopAudioPlayback();
  const token = playToken;
  activeAudioId.set(id);
  try {
    await goPlayAudio(uri, opts?.rate ?? 1);
    if (token === playToken) {
      activeAudioId.set(null);
      opts?.onEnded?.();
    }
  } catch (err) {
    if (token === playToken) {
      activeAudioId.set(null);
    }
    throw err;
  }
}
