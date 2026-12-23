// [INPUT]: 依赖 nsgo 的 signal、./settingsData 的 ASR/TTS/LLM 预设、./voiceClient 的 VoiceConfig/loadVoiceConfig/saveVoiceConfig
// [OUTPUT]: 导出 InputMode/VoiceState/RightDrawerTab 类型、applyConfigPatch/switchChannelMode/switchChannelProvider 辅助函数与 createWorkbench
// [POS]: mavis/ 的对话工作台共享状态层，统一维护 ASR/TTS/LLM 三路独立本地/在线配置与按服务商隔离的密钥档案，供 MavisApp、SettingsDialog 与 AISettingsPanel 同源持有。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal } from "nsgo";
import {
  ASR_PRESETS,
  findPresetById,
  LLM_PRESETS,
  TTS_PRESETS,
  voicesForTTSProvider,
  type ProviderPreset,
} from "./settingsData";
import {
  loadVoiceConfig,
  saveVoiceConfig,
  type ProviderProfile,
  type ServiceMode,
  type VoiceConfig,
} from "./voiceClient";

export type InputMode = "voice" | "text";
export type VoiceState = "idle" | "listening" | "thinking" | "speaking";
export type RightDrawerTab = "subtitles" | "vocab" | "rewrite";
export type ServiceChannel = "asr" | "tts" | "llm";

function presetsFor(ch: ServiceChannel): ProviderPreset[] {
  if (ch === "asr") return ASR_PRESETS;
  if (ch === "tts") return TTS_PRESETS;
  return LLM_PRESETS;
}

function readChannel(c: VoiceConfig, ch: ServiceChannel) {
  if (ch === "asr") {
    return {
      mode: c.asrMode,
      providerID: c.asrProviderID,
      baseURL: c.asrBaseURL,
      apiKey: c.asrAPIKey,
      model: c.asrModel,
      providers: c.asrProviders ?? {},
    };
  }
  if (ch === "tts") {
    return {
      mode: c.ttsMode,
      providerID: c.ttsProviderID,
      baseURL: c.ttsBaseURL,
      apiKey: c.ttsAPIKey,
      model: c.ttsModel,
      providers: c.ttsProviders ?? {},
    };
  }
  return {
    mode: c.llmMode,
    providerID: c.llmProviderID,
    baseURL: c.llmBaseURL,
    apiKey: c.llmAPIKey,
    model: c.llmModel,
    providers: c.llmProviders ?? {},
  };
}

function writeChannel(
  c: VoiceConfig,
  ch: ServiceChannel,
  vals: {
    mode: ServiceMode;
    providerID: string;
    baseURL: string;
    apiKey: string;
    model: string;
    providers: Record<string, ProviderProfile>;
  },
): VoiceConfig {
  if (ch === "asr") {
    return {
      ...c,
      asrMode: vals.mode,
      asrProviderID: vals.providerID,
      asrBaseURL: vals.baseURL,
      asrAPIKey: vals.apiKey,
      asrModel: vals.model,
      asrProviders: vals.providers,
    };
  }
  if (ch === "tts") {
    return {
      ...c,
      ttsMode: vals.mode,
      ttsProviderID: vals.providerID,
      ttsBaseURL: vals.baseURL,
      ttsAPIKey: vals.apiKey,
      ttsModel: vals.model,
      ttsProviders: vals.providers,
    };
  }
  return {
    ...c,
    llmMode: vals.mode,
    llmProviderID: vals.providerID,
    llmBaseURL: vals.baseURL,
    llmAPIKey: vals.apiKey,
    llmModel: vals.model,
    llmProviders: vals.providers,
  };
}

function profileKey(mode: ServiceMode, providerID: string): string {
  return mode === "local" && providerID === "local-speech" ? "local-speech" : providerID;
}

/** 将补丁合入配置并同步写回当前通道的独立服务商档案。 */
export function applyConfigPatch(cur: VoiceConfig, patch: Partial<VoiceConfig>): VoiceConfig {
  let next: VoiceConfig = { ...cur, ...patch };
  for (const ch of ["asr", "tts", "llm"] as ServiceChannel[]) {
    const s = readChannel(next, ch);
    const key = profileKey(s.mode, s.mode === "local" && ch !== "llm" ? "local-speech" : s.providerID || "custom");
    const providers = { ...s.providers, [key]: { baseURL: s.baseURL, apiKey: s.apiKey, model: s.model } };
    next = writeChannel(next, ch, { ...s, providers });
  }
  return next;
}

/** 切换某一路（ASR/TTS/LLM）在本地与在线模式间切换，并自动恢复该模式下已保存的端点与密钥。 */
export function switchChannelMode(cur: VoiceConfig, ch: ServiceChannel, targetMode: ServiceMode): VoiceConfig {
  const s = readChannel(cur, ch);
  if (s.mode === targetMode) return cur;

  const list = presetsFor(ch);
  const oldKey = profileKey(s.mode, s.mode === "local" && ch !== "llm" ? "local-speech" : s.providerID || "custom");
  const providers: Record<string, ProviderProfile> = {
    ...s.providers,
    [oldKey]: { baseURL: s.baseURL, apiKey: s.apiKey, model: s.model },
  };

  const candidates = list.filter((p) => p.mode === targetMode);
  const currentMatches = candidates.find((p) => p.id === s.providerID);
  const savedMatch = candidates.find((p) => providers[p.id]);
  const chosen = currentMatches ?? savedMatch ?? candidates[0];
  const nextID = chosen?.id ?? (targetMode === "local" ? "local-speech" : "dashscope");
  const saved = providers[nextID];
  const nextProfile: ProviderProfile = saved ?? {
    baseURL: chosen?.baseURL ?? "",
    apiKey: "",
    model: chosen?.model ?? "",
  };
  providers[nextID] = nextProfile;

  let next = writeChannel(cur, ch, {
    mode: targetMode,
    providerID: nextID,
    baseURL: nextProfile.baseURL,
    apiKey: nextProfile.apiKey,
    model: nextProfile.model,
    providers,
  });
  if (ch === "tts") {
    next = syncTTSVoiceForProvider(next, targetMode === "local" ? "local-speech" : nextID);
  }
  return next;
}

function syncTTSVoiceForProvider(c: VoiceConfig, providerID: string): VoiceConfig {
  const list = voicesForTTSProvider(providerID);
  if (list.length === 0) return c;
  if (list.some((v) => v.id === c.ttsVoice)) return c;
  return { ...c, ttsVoice: list[0].id };
}

/** 在当前通道切换服务商，严格隔离保存并恢复各自密钥、URL 与模型。 */
export function switchChannelProvider(cur: VoiceConfig, ch: ServiceChannel, nextID: string): VoiceConfig {
  if (!nextID) return cur;
  const s = readChannel(cur, ch);
  const list = presetsFor(ch);
  const preset = findPresetById(list, nextID);
  const nextMode: ServiceMode = preset?.mode ?? s.mode;
  if (nextID === s.providerID && nextMode === s.mode) return cur;

  const oldKey = profileKey(s.mode, s.mode === "local" && ch !== "llm" ? "local-speech" : s.providerID || "custom");
  const providers: Record<string, ProviderProfile> = {
    ...s.providers,
    [oldKey]: { baseURL: s.baseURL, apiKey: s.apiKey, model: s.model },
  };
  const saved = providers[nextID];
  const nextProfile: ProviderProfile = saved ?? {
    baseURL: preset?.baseURL ?? "",
    apiKey: "",
    model: preset?.model ?? "",
  };
  providers[nextID] = nextProfile;

  let next = writeChannel(cur, ch, {
    mode: nextMode,
    providerID: nextID,
    baseURL: nextProfile.baseURL,
    apiKey: nextProfile.apiKey,
    model: nextProfile.model,
    providers,
  });
  if (ch === "tts") {
    next = syncTTSVoiceForProvider(next, nextMode === "local" ? "local-speech" : nextID);
  }
  return next;
}

export function createWorkbench() {
  const rightOpen = signal(false);
  const rightTab = signal<RightDrawerTab>("subtitles");
  const rightWidth = signal(320);

  const inputMode = signal<InputMode>("voice");
  const voiceState = signal<VoiceState>("idle");
  const liveActive = signal(false);
  const liveTranscript = signal("");
  const voiceConfig = signal<VoiceConfig>(loadVoiceConfig());

  const persist = (next: VoiceConfig) => {
    voiceConfig.set(next);
    try {
      saveVoiceConfig(next);
    } catch {
      // 落盘失败时保留内存态，不中断当前对话
    }
  };

  const toggleInputMode = () => {
    inputMode.set(inputMode() === "voice" ? "text" : "voice");
    voiceState.set("idle");
  };

  const openRightTab = (tab: RightDrawerTab) => {
    rightTab.set(tab);
    rightOpen.set(true);
  };

  return {
    rightOpen,
    rightTab,
    rightWidth,
    inputMode,
    voiceState,
    liveActive,
    liveTranscript,
    voiceConfig,
    toggleInputMode,
    openRightTab,
    updateVoiceConfig: (patch: Partial<VoiceConfig>) => persist(applyConfigPatch(voiceConfig(), patch)),
    setChannelMode: (ch: ServiceChannel, mode: ServiceMode) => persist(switchChannelMode(voiceConfig(), ch, mode)),
    selectChannelProvider: (ch: ServiceChannel, id: string) => persist(switchChannelProvider(voiceConfig(), ch, id)),
  };
}

export type Workbench = ReturnType<typeof createWorkbench>;
