// [INPUT]: 依赖 nsgo 的 Clipboard/colorScheme/Scroll/setColorScheme/signal/Text/token/View、components/ui 的 Badge/Button/Dialog/DialogPopup/Icon/Input/Select/Slider/Switch/Tabs/toastManager、./AISettingsPanel、./WorkspaceViews、../providerIcons、../settingsData、../voiceClient、../workbench、../theme
// [OUTPUT]: 导出 SettingsDialog（复刻 Curio 双栏 macOS 设置弹窗：ASR、TTS、AI 模型三路完全独立支持本地/在线切换与按服务商隔离密钥）
// [POS]: mavis/components 的全局设置弹窗。由 Sidebar 底部设置按钮或 GalleryApp 弹出；传入 workbench 时实时同步工作台配置。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, colorScheme, Scroll, setColorScheme, signal, Text, token, View } from "nsgo";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Dialog, DialogPopup } from "../../components/ui/dialog";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Select, type SelectOption } from "../../components/ui/select";
import { Slider } from "../../components/ui/slider";
import { Switch } from "../../components/ui/switch";
import { Tabs, TabsList, TabsTab } from "../../components/ui/tabs";
import { toastManager } from "../../components/ui/toast";
import { providerIconUri } from "../providerIcons";
import {
  ASR_LANG_OPTIONS,
  ASR_PRESETS,
  findPresetById,
  LOCAL_SPEECH_URL,
  SEARCH_INDEX,
  SETTINGS_SECTIONS,
  THEME_OPTIONS,
  TTS_PRESETS,
  voicesForTTSProvider,
  type ProviderPreset,
  type SectionKey,
} from "../settingsData";
import { C, FONT, MONO } from "../theme";
import {
  checkServiceHealth,
  clearTTSCache,
  errMessage,
  formatBytes,
  getServerStatus,
  getTTSCacheStats,
  getVoiceConfigPath,
  loadVoiceConfig,
  saveVoiceConfig,
  startLocalServer,
  stopLocalServer,
  type ServerStatus,
  type ServiceMode,
  type TTSCacheStats,
  type VoiceConfig,
} from "../voiceClient";
import {
  applyConfigPatch,
  switchChannelMode,
  switchChannelProvider,
  type ServiceChannel,
  type Workbench,
} from "../workbench";
import { AISettingsPanel } from "./AISettingsPanel";
import { PluginsView } from "./WorkspaceViews";

function isDark(): boolean {
  return colorScheme() === "dark";
}

function surfaceCardBg(): string {
  return isDark() ? "#1c1c1e" : "#f4f4f5";
}

function serverStateLabel(st: ServerStatus): string {
  switch (st.state) {
    case "running":
      return `运行中 · PID ${st.pid}`;
    case "external":
      return "已复用外部服务";
    case "starting":
      return "启动中…";
    case "restarting":
      return st.message || "重启中…";
    case "error":
      return st.message || "异常";
    default:
      return "未启动";
  }
}

export function SettingsDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workbench?: Workbench;
}) {
  const tab = signal<SectionKey>("asr");
  const searchQuery = signal("");
  const localCfg = signal<VoiceConfig>(loadVoiceConfig());
  const serverBusy = signal(false);
  const serverStatus = signal<ServerStatus>(getServerStatus());
  const cacheStats = signal<TTSCacheStats>(getTTSCacheStats());
  const asrChecking = signal(false);
  const asrHealthMsg = signal("");
  const asrHealthOk = signal<boolean | null>(null);
  const ttsChecking = signal(false);
  const ttsHealthMsg = signal("");
  const ttsHealthOk = signal<boolean | null>(null);
  const showAsrKey = signal(false);
  const showTtsKey = signal(false);
  const aiTestStatus = signal<"idle" | "ok" | "error">("idle");

  const cfg = () => (props.workbench ? props.workbench.voiceConfig() : localCfg());

  const persistLocal = (next: VoiceConfig) => {
    localCfg.set(next);
    try {
      saveVoiceConfig(next);
    } catch {
      // 忽略落盘错误
    }
  };

  const update = (patch: Partial<VoiceConfig>) => {
    if (props.workbench) props.workbench.updateVoiceConfig(patch);
    else persistLocal(applyConfigPatch(localCfg(), patch));
  };

  const setChannelMode = (ch: ServiceChannel, mode: ServiceMode) => {
    if (props.workbench) props.workbench.setChannelMode(ch, mode);
    else persistLocal(switchChannelMode(localCfg(), ch, mode));
    if (ch === "asr") {
      asrHealthMsg.set("");
      asrHealthOk.set(null);
    } else if (ch === "tts") {
      ttsHealthMsg.set("");
      ttsHealthOk.set(null);
    }
  };

  const selectChannelProvider = (ch: ServiceChannel, id: string) => {
    if (props.workbench) props.workbench.selectChannelProvider(ch, id);
    else persistLocal(switchChannelProvider(localCfg(), ch, id));
    if (ch === "asr") {
      asrHealthMsg.set("");
      asrHealthOk.set(null);
    } else if (ch === "tts") {
      ttsHealthMsg.set("");
      ttsHealthOk.set(null);
    }
  };

  const refreshMeta = () => {
    serverStatus.set(getServerStatus());
    cacheStats.set(getTTSCacheStats());
  };

  const apiOptionsFor = (presets: ProviderPreset[]): SelectOption[] => {
    const dark = isDark();
    return presets
      .filter((p) => p.mode === "api")
      .map((p) => {
        const uri = providerIconUri(p.id, dark);
        return {
          value: p.id,
          title: p.label,
          iconUri: uri || undefined,
          iconName: uri ? undefined : "sliders-horizontal",
        };
      });
  };

  const testEndpoint = async (ch: "asr" | "tts") => {
    const isAsr = ch === "asr";
    const busy = isAsr ? asrChecking : ttsChecking;
    const msgSig = isAsr ? asrHealthMsg : ttsHealthMsg;
    const okSig = isAsr ? asrHealthOk : ttsHealthOk;
    if (busy()) return;
    busy.set(true);
    msgSig.set("");
    const c = cfg();
    const base = isAsr ? c.asrBaseURL : c.ttsBaseURL;
    const key = isAsr ? (c.asrMode === "local" ? "" : c.asrAPIKey) : (c.ttsMode === "local" ? "" : c.ttsAPIKey);
    try {
      const res = await checkServiceHealth(base, key);
      okSig.set(res.ok);
      msgSig.set(res.message);
      refreshMeta();
      if (res.ok) toastManager.success(res.message);
      else toastManager.error(res.message);
    } catch (err) {
      const msg = errMessage(err);
      okSig.set(false);
      msgSig.set(msg);
      toastManager.error(msg);
    } finally {
      busy.set(false);
    }
  };

  const toggleManagedServer = async () => {
    if (serverBusy()) return;
    const st = serverStatus();
    if (st.state === "running" || st.state === "starting" || st.state === "restarting") {
      stopLocalServer();
      setTimeout(refreshMeta, 300);
      toastManager.info("已停止托管语音服务");
      return;
    }
    serverBusy.set(true);
    serverStatus.set({ ...st, state: "starting", message: "正在启动…" });
    try {
      const next = await startLocalServer();
      serverStatus.set(next);
      toastManager.success(next.message);
    } catch (err) {
      const msg = errMessage(err);
      serverStatus.set(getServerStatus());
      toastManager.error(msg);
    } finally {
      serverBusy.set(false);
    }
  };

  const pasteKey = async (ch: "asr" | "tts") => {
    try {
      const txt = (await Clipboard.readText()).trim();
      if (!txt) {
        toastManager.info("剪贴板为空");
        return;
      }
      if (ch === "asr") update({ asrAPIKey: txt });
      else update({ ttsAPIKey: txt });
      toastManager.success("已填入 API Key");
    } catch {
      toastManager.error("无法读取剪贴板");
    }
  };

  const handleClearCache = () => {
    const next = clearTTSCache();
    cacheStats.set(next);
    toastManager.success("已清理 TTS 缓存");
  };

  const copyConfigPath = async () => {
    const path = getVoiceConfigPath();
    try {
      await Clipboard.writeText(path);
      toastManager.info("已复制配置文件路径");
    } catch {
      toastManager.info(path);
    }
  };

  const jumpToSection = (section: SectionKey) => {
    searchQuery.set("");
    tab.set(section);
  };

  const searchResults = () => {
    const q = searchQuery().trim().toLowerCase();
    if (!q) return [];
    const terms = q.split(/\s+/).filter(Boolean);
    return SEARCH_INDEX.filter((entry) => {
      const hay = `${entry.sectionLabel} ${entry.title} ${entry.desc} ${entry.keywords}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  };

  const currentSection = () => SETTINGS_SECTIONS.find((s) => s.key === tab()) ?? SETTINGS_SECTIONS[0];
  const pageTitle = () => (searchQuery().trim() ? "搜索" : currentSection().label);
  const serverRunning = () => {
    const s = serverStatus().state;
    return s === "running" || s === "starting" || s === "restarting";
  };

  const asrLocal = () => cfg().asrMode === "local";
  const ttsLocal = () => cfg().ttsMode === "local";
  const llmLocal = () => cfg().llmMode === "local";

  const asrModels = () => {
    const preset = findPresetById(ASR_PRESETS, asrLocal() ? "local-speech" : cfg().asrProviderID);
    return preset?.models ?? [];
  };
  const ttsModels = () => {
    const preset = findPresetById(TTS_PRESETS, ttsLocal() ? "local-speech" : cfg().ttsProviderID);
    return preset?.models ?? [];
  };
  const ttsVoices = () => voicesForTTSProvider(ttsLocal() ? "local-speech" : cfg().ttsProviderID);
  const ttsIsDeepgram = () => !ttsLocal() && cfg().ttsProviderID === "deepgram";

  const aiConfigured = () =>
    Boolean(cfg().llmBaseURL.trim() && cfg().llmModel.trim() && (llmLocal() || cfg().llmAPIKey.trim()));

  return (
    <Dialog
      open={props.open}
      onOpenChange={(o) => {
        if (o) {
          refreshMeta();
          searchQuery.set("");
        }
        props.onOpenChange(o);
      }}
    >
      <DialogPopup showCloseButton={false} class="h-[640px] max-w-[860px] overflow-hidden p-0">
        <View class="flex min-h-0 flex-1 flex-row overflow-hidden" style={{ backgroundColor: C.sidebar }}>
          {/* 左侧导航栏 */}
          <View style={{ width: 204, flexShrink: 0, flexDirection: "column", paddingTop: 14, paddingBottom: 10, paddingHorizontal: 10, gap: 10, backgroundColor: C.sidebar }}>
            <View style={{ height: 32, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 9, borderRadius: 8, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg }}>
              <Icon name="search" size={13} color={token("muted-foreground")} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Input unstyled size="sm" value={searchQuery()} onChange={(v) => searchQuery.set(v)} placeholder="搜索" accessibilityLabel="搜索设置" />
              </View>
              {searchQuery().trim() ? (
                <View role="button" accessibilityLabel="清除搜索" onPress={() => searchQuery.set("")} style={{ padding: 2 }}>
                  <Icon name="x" size={12} color={C.text2} />
                </View>
              ) : null}
            </View>

            <View style={{ gap: 2 }}>
              <Each of={SETTINGS_SECTIONS} key={(s) => s.key}>
                {(s) => (
                  <NavItem icon={s().icon} label={s().label} active={tab() === s().key && !searchQuery().trim()} onPress={() => jumpToSection(s().key)} />
                )}
              </Each>
            </View>

            <View style={{ flex: 1 }} />

            <View
              role="button"
              accessibilityLabel="复制配置文件路径"
              onPress={() => void copyConfigPath()}
              class="flex h-[32px] w-full shrink-0 cursor-pointer flex-row items-center justify-center gap-[6px] rounded-lg transition hover:bg-sidebar-accent"
            >
              <Icon name="code" size={14} color={token("muted-foreground")} />
              <Text style={{ fontFamily: FONT, fontSize: 12.5, color: C.text2 }}>复制配置路径</Text>
            </View>
          </View>

          {/* 右侧圆角卡片容器 */}
          <View style={{ flex: 1, minWidth: 0, minHeight: 0, paddingTop: 8, paddingRight: 8, paddingBottom: 8, paddingLeft: 0 }}>
            <View style={{ flex: 1, minWidth: 0, minHeight: 0, flexDirection: "column", borderRadius: 14, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg, overflow: "hidden" }}>
              <View style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 24, paddingTop: 18, paddingBottom: 12, gap: 12 }}>
                <Text style={{ fontFamily: FONT, fontSize: 20, fontWeight: "700", color: C.text }}>{pageTitle()}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 0 }}>
                  {tab() === "ai" && !searchQuery().trim() ? (
                    <Badge variant={aiTestStatus() === "ok" ? "success" : aiConfigured() ? "info" : "secondary"}>
                      {aiTestStatus() === "ok" ? "已连通" : llmLocal() ? "本地" : aiConfigured() ? "在线" : "未配置"}
                    </Badge>
                  ) : null}
                  {tab() === "asr" && !searchQuery().trim() ? (
                    <Badge variant={asrLocal() ? (serverStatus().state === "running" || serverStatus().state === "external" ? "success" : "secondary") : "info"}>
                      {asrLocal() ? `本地 · ${serverStateLabel(serverStatus())}` : "在线 API"}
                    </Badge>
                  ) : null}
                  {tab() === "tts" && !searchQuery().trim() ? (
                    <Badge variant={ttsLocal() ? (serverStatus().state === "running" || serverStatus().state === "external" ? "success" : "secondary") : "info"}>
                      {ttsLocal() ? `本地 · ${serverStateLabel(serverStatus())}` : "在线 API"}
                    </Badge>
                  ) : null}
                  <Button size="icon-sm" variant="ghost" accessibilityLabel="关闭设置" onPress={() => props.onOpenChange(false)}>
                    <Icon name="x" size={16} color={token("foreground")} />
                  </Button>
                </View>
              </View>

              {tab() === "plugins" && !searchQuery().trim() ? (
                <PluginsView />
              ) : (
                <Scroll class="min-h-0 flex-1" contentStyle={{ paddingHorizontal: 24, paddingBottom: 24, gap: 16 }}>
                  {searchQuery().trim() ? (
                    <SettingsGroup title="搜索结果">
                      {searchResults().length === 0 ? (
                        <View style={{ padding: 18, alignItems: "center" }}>
                          <Text style={{ fontFamily: FONT, fontSize: 12.5, color: C.text2 }}>没有找到匹配的设置项</Text>
                        </View>
                      ) : (
                        <Each of={searchResults()} key={(e) => `${e.section}:${e.title}`}>
                          {(e) => (
                            <View
                              role="button"
                              accessibilityLabel={e().title}
                              onPress={() => jumpToSection(e().section)}
                              class="flex w-full cursor-pointer flex-row items-center justify-between gap-3 px-4 py-3 transition hover:bg-accent/40"
                              style={{ borderBottomWidth: 1, borderBottomColor: C.border }}
                            >
                              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                                <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text }}>{e().title}</Text>
                                <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text2 }}>{`${e().sectionLabel} · ${e().desc}`}</Text>
                              </View>
                              <Icon name="chevron-right" size={14} color={token("muted-foreground")} />
                            </View>
                          )}
                        </Each>
                      )}
                    </SettingsGroup>
                  ) : tab() === "ai" ? (
                    <AISettingsPanel
                      open={props.open}
                      active={tab() === "ai" && !searchQuery().trim()}
                      config={cfg}
                      update={update}
                      setMode={(m) => setChannelMode("llm", m)}
                      selectProvider={(id) => selectChannelProvider("llm", id)}
                      surfaceCardBg={surfaceCardBg}
                      onTestStatusChange={(s) => aiTestStatus.set(s)}
                    />
                  ) : tab() === "appearance" ? (
                    <SettingsGroup title="界面外观">
                      <SettingRow title="外观" desc="切换浅色或深色界面模式" last>
                        <Tabs
                          value={isDark() ? "dark" : "light"}
                          onChange={(v) => setColorScheme(v === "dark" ? "dark" : "light")}
                        >
                          <TabsList size="sm">
                            <Each of={THEME_OPTIONS} key={(o) => o.value}>
                              {(opt) => <TabsTab value={opt().value}>{opt().label}</TabsTab>}
                            </Each>
                          </TabsList>
                        </Tabs>
                      </SettingRow>
                    </SettingsGroup>
                  ) : tab() === "asr" ? (
                    <View style={{ gap: 16 }}>
                      <SettingsGroup title="语音识别接口">
                        <SettingRow title="运行模式" desc={asrLocal() ? "本机 speech.cpp（Qwen3-ASR Q6_K + Silero VAD）" : "独立在线 ASR API（与 TTS 互不干扰）"}>
                          <Tabs value={cfg().asrMode} onChange={(v) => setChannelMode("asr", v as ServiceMode)}>
                            <TabsList size="sm">
                              <TabsTab value="local">本地</TabsTab>
                              <TabsTab value="api">在线</TabsTab>
                            </TabsList>
                          </Tabs>
                        </SettingRow>

                        {asrLocal() ? (
                          <SettingRow
                            title="本地托管服务"
                            desc={serverStateLabel(serverStatus())}
                            descColor={serverStatus().state === "error" ? C.red : serverStatus().state === "running" || serverStatus().state === "external" ? C.success : undefined}
                          >
                            <Button
                              size="sm"
                              variant={serverRunning() ? "outline" : "default"}
                              disabled={serverBusy()}
                              onPress={() => void toggleManagedServer()}
                            >
                              {serverBusy() ? "启动中…" : serverRunning() ? "停止" : "启动"}
                            </Button>
                          </SettingRow>
                        ) : (
                          <SettingRow title="ASR 服务商">
                            <View style={{ width: 260 }}>
                              <Select
                                searchable
                                searchPlaceholder="搜索服务商..."
                                items={apiOptionsFor(ASR_PRESETS)}
                                value={cfg().asrProviderID}
                                onChange={(v) => {
                                  if (v) selectChannelProvider("asr", v);
                                }}
                                accessibilityLabel="选择 ASR 服务商"
                              />
                            </View>
                          </SettingRow>
                        )}

                        <SettingRow title="Base URL">
                          <View style={{ width: 340 }}>
                            <Input value={cfg().asrBaseURL} placeholder={LOCAL_SPEECH_URL} onChange={(v) => update({ asrBaseURL: v })} />
                          </View>
                        </SettingRow>

                        {asrLocal() ? null : (
                          <SettingRow title="API Key">
                            <View style={{ width: 340, flexDirection: "row", alignItems: "center", gap: 6 }}>
                              <View style={{ flex: 1, minWidth: 0 }}>
                                <Input
                                  masked={!showAsrKey()}
                                  value={cfg().asrAPIKey}
                                  placeholder="留空读取环境变量"
                                  onChange={(v) => update({ asrAPIKey: v })}
                                />
                              </View>
                              <Button size="sm" variant="outline" onPress={() => void pasteKey("asr")}>
                                粘贴
                              </Button>
                              <Button size="sm" variant="ghost" onPress={() => showAsrKey.set(!showAsrKey())}>
                                {showAsrKey() ? "隐藏" : "显示"}
                              </Button>
                            </View>
                          </SettingRow>
                        )}

                        <ModelChipsRow
                          title="ASR 模型"
                          value={cfg().asrModel}
                          placeholder="qwen3-asr-0.6b:q6_k"
                          models={asrModels()}
                          onChange={(v) => update({ asrModel: v })}
                        />

                        <SettingRow title="测试 ASR 连接" desc={asrHealthMsg() || undefined} descColor={asrHealthOk() === false ? C.red : asrHealthOk() === true ? C.success : undefined} last>
                          <Button size="sm" variant="outline" disabled={asrChecking()} onPress={() => void testEndpoint("asr")}>
                            {asrChecking() ? "测试中…" : "测试连接"}
                          </Button>
                        </SettingRow>
                      </SettingsGroup>

                      <SettingsGroup title="识别与实时打断">
                        <SettingRow title="识别语种">
                          <View style={{ width: 200 }}>
                            <Select
                              items={ASR_LANG_OPTIONS.map((o) => ({ value: o.value, title: o.label }))}
                              value={cfg().asrLanguage}
                              onChange={(v) => {
                                if (v) update({ asrLanguage: v });
                              }}
                              accessibilityLabel="选择识别语种"
                            />
                          </View>
                        </SettingRow>

                        <SliderRow
                          title="VAD 停顿阈值"
                          valueLabel={`${cfg().vadSilenceMs} ms`}
                          value={cfg().vadSilenceMs}
                          min={200}
                          max={1500}
                          step={50}
                          onChange={(n) => update({ vadSilenceMs: Math.round(n) })}
                        />

                        <SwitchRow
                          title="语音自动转文字"
                          checked={cfg().autoTranscript}
                          onChange={(v) => update({ autoTranscript: v })}
                          last
                        />
                      </SettingsGroup>
                    </View>
                  ) : (
                    <View style={{ gap: 16 }}>
                      <SettingsGroup title="语音合成接口">
                        <SettingRow title="运行模式" desc={ttsLocal() ? "本机 speech.cpp（Qwen3-TTS 0.6B Q8_0）" : "独立在线 TTS API（与 ASR 互不干扰）"}>
                          <Tabs value={cfg().ttsMode} onChange={(v) => setChannelMode("tts", v as ServiceMode)}>
                            <TabsList size="sm">
                              <TabsTab value="local">本地</TabsTab>
                              <TabsTab value="api">在线</TabsTab>
                            </TabsList>
                          </Tabs>
                        </SettingRow>

                        {ttsLocal() ? (
                          <SettingRow
                            title="本地托管服务"
                            desc={serverStateLabel(serverStatus())}
                            descColor={serverStatus().state === "error" ? C.red : serverStatus().state === "running" || serverStatus().state === "external" ? C.success : undefined}
                          >
                            <Button
                              size="sm"
                              variant={serverRunning() ? "outline" : "default"}
                              disabled={serverBusy()}
                              onPress={() => void toggleManagedServer()}
                            >
                              {serverBusy() ? "启动中…" : serverRunning() ? "停止" : "启动"}
                            </Button>
                          </SettingRow>
                        ) : (
                          <SettingRow title="TTS 服务商">
                            <View style={{ width: 260 }}>
                              <Select
                                searchable
                                searchPlaceholder="搜索服务商..."
                                items={apiOptionsFor(TTS_PRESETS)}
                                value={cfg().ttsProviderID}
                                onChange={(v) => {
                                  if (v) selectChannelProvider("tts", v);
                                }}
                                accessibilityLabel="选择 TTS 服务商"
                              />
                            </View>
                          </SettingRow>
                        )}

                        <SettingRow title="Base URL">
                          <View style={{ width: 340 }}>
                            <Input value={cfg().ttsBaseURL} placeholder={LOCAL_SPEECH_URL} onChange={(v) => update({ ttsBaseURL: v })} />
                          </View>
                        </SettingRow>

                        {ttsLocal() ? null : (
                          <SettingRow title="API Key">
                            <View style={{ width: 340, flexDirection: "row", alignItems: "center", gap: 6 }}>
                              <View style={{ flex: 1, minWidth: 0 }}>
                                <Input
                                  masked={!showTtsKey()}
                                  value={cfg().ttsAPIKey}
                                  placeholder="留空读取环境变量"
                                  onChange={(v) => update({ ttsAPIKey: v })}
                                />
                              </View>
                              <Button size="sm" variant="outline" onPress={() => void pasteKey("tts")}>
                                粘贴
                              </Button>
                              <Button size="sm" variant="ghost" onPress={() => showTtsKey.set(!showTtsKey())}>
                                {showTtsKey() ? "隐藏" : "显示"}
                              </Button>
                            </View>
                          </SettingRow>
                        )}

                        <ModelChipsRow
                          title="TTS 模型"
                          value={cfg().ttsModel}
                          placeholder="qwen3-tts-0.6b"
                          models={ttsModels()}
                          onChange={(v) => update({ ttsModel: v })}
                        />

                        <SettingRow title="测试 TTS 连接" desc={ttsHealthMsg() || undefined} descColor={ttsHealthOk() === false ? C.red : ttsHealthOk() === true ? C.success : undefined} last>
                          <Button size="sm" variant="outline" disabled={ttsChecking()} onPress={() => void testEndpoint("tts")}>
                            {ttsChecking() ? "测试中…" : "测试连接"}
                          </Button>
                        </SettingRow>
                      </SettingsGroup>

                      <SettingsGroup title="音色与播报">
                        {ttsIsDeepgram() ? (
                          <SettingRow title="助手音色" desc="Deepgram TTS 通过上方 TTS 模型（如 aura-2-thalia-en）直接指定音色" />
                        ) : (
                          <View style={{ paddingHorizontal: 16, paddingVertical: 13, gap: 10 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 20 }}>
                              <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text }}>助手音色</Text>
                              {ttsLocal() ? null : (
                                <View style={{ width: 340, flexShrink: 0 }}>
                                  <Input
                                    value={cfg().ttsVoice}
                                    placeholder="输入音色名或 Voice ID"
                                    onChange={(v) => update({ ttsVoice: v })}
                                  />
                                </View>
                              )}
                            </View>
                            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                              <Each of={ttsVoices()} key={(v) => v.id}>
                                {(v) => {
                                  const active = () => cfg().ttsVoice === v().id;
                                  return (
                                    <View
                                      role="button"
                                      accessibilityLabel={v().label}
                                      onPress={() => {
                                        update({ ttsVoice: v().id });
                                        toastManager.success(`已切换音色：${v().label}`);
                                      }}
                                      class="cursor-pointer transition"
                                      style={{
                                        height: 30,
                                        paddingHorizontal: 12,
                                        borderRadius: 8,
                                        borderWidth: 1,
                                        borderColor: active() ? C.accent : C.border,
                                        backgroundColor: active() ? C.bg : "transparent",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        boxShadow: active() ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                                      }}
                                    >
                                      <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: active() ? "600" : "400", color: active() ? C.text : C.text2 }}>
                                        {v().label}
                                      </Text>
                                    </View>
                                  );
                                }}
                              </Each>
                            </View>
                          </View>
                        )}
                        <View style={{ height: 1, backgroundColor: C.border, marginHorizontal: 16 }} />

                        <SliderRow
                          title="朗读语速"
                          valueLabel={`${cfg().ttsSpeed.toFixed(2)}×`}
                          value={Math.round(cfg().ttsSpeed * 100)}
                          min={75}
                          max={125}
                          step={5}
                          onChange={(n) => update({ ttsSpeed: Math.round(n) / 100 })}
                          last
                        />
                      </SettingsGroup>

                      <SettingsGroup title="TTS 缓存（LRU）">
                        <SettingRow
                          title="当前占用"
                          desc={`${cacheStats().files} 个文件 · ${formatBytes(cacheStats().bytes)} / ${cfg().ttsCacheMaxMB} MB`}
                        >
                          <Button size="sm" variant="outline" onPress={handleClearCache}>
                            清理缓存
                          </Button>
                        </SettingRow>
                        <SliderRow
                          title="容量上限"
                          valueLabel={`${cfg().ttsCacheMaxMB} MB`}
                          value={cfg().ttsCacheMaxMB}
                          min={50}
                          max={1000}
                          step={50}
                          onChange={(n) => update({ ttsCacheMaxMB: Math.round(n) })}
                          last
                        />
                      </SettingsGroup>
                    </View>
                  )}
                </Scroll>
              )}
            </View>
          </View>
        </View>
      </DialogPopup>
    </Dialog>
  );
}

function NavItem(props: { icon: string; label: string; active: boolean; onPress: () => void }) {
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      accessibilityState={{ selected: props.active }}
      onPress={props.onPress}
      class="flex h-[34px] w-full shrink-0 cursor-pointer flex-row items-center gap-[9px] rounded-lg border px-[10px] transition hover:bg-sidebar-accent"
      classList={{
        "border-border bg-background": props.active,
        "border-transparent": !props.active,
      }}
      style={{ boxShadow: props.active ? "0 1px 2px rgba(0,0,0,0.06)" : "none" }}
    >
      <Icon name={props.icon} size={15} color={token(props.active ? "foreground" : "muted-foreground")} />
      <Text style={{ fontFamily: FONT, fontSize: 13, fontWeight: props.active ? "600" : "500", color: props.active ? C.text : C.text2 }}>
        {props.label}
      </Text>
    </View>
  );
}

function SettingsGroup(props: { title: string; children?: unknown }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text2, paddingLeft: 4 }}>
        {props.title}
      </Text>
      <View style={{ borderRadius: 12, borderWidth: 1, borderColor: C.border, backgroundColor: surfaceCardBg(), overflow: "hidden" }}>
        {props.children as never}
      </View>
    </View>
  );
}

function SettingRow(props: {
  title: string;
  desc?: string;
  descColor?: string;
  last?: boolean;
  children?: unknown;
}) {
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 20, paddingHorizontal: 16, paddingVertical: 13 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text }}>
            {props.title}
          </Text>
          {props.desc ? (
            <Text style={{ fontFamily: FONT, fontSize: 12, lineHeight: 17, color: props.descColor ?? C.text2 }}>
              {props.desc}
            </Text>
          ) : null}
        </View>
        <View style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
          {props.children as never}
        </View>
      </View>
      {props.last ? null : <View style={{ height: 1, backgroundColor: C.border, marginHorizontal: 16 }} />}
    </View>
  );
}

function ModelChipsRow(props: {
  title: string;
  value: string;
  placeholder: string;
  models: string[];
  onChange: (v: string) => void;
}) {
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 20, paddingHorizontal: 16, paddingTop: 13, paddingBottom: props.models.length > 0 ? 10 : 13 }}>
        <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text }}>
          {props.title}
        </Text>
        <View style={{ width: 340, flexShrink: 0 }}>
          <Input value={props.value} placeholder={props.placeholder} onChange={props.onChange} />
        </View>
      </View>
      {props.models.length > 0 ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 14, flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Each of={props.models} key={(m) => m}>
            {(m) => {
              const active = () => props.value.trim() === m();
              return (
                <View
                  role="button"
                  accessibilityLabel={m()}
                  accessibilityState={{ selected: active() }}
                  onPress={() => props.onChange(m())}
                  class="cursor-pointer transition"
                  style={{
                    height: 28,
                    paddingHorizontal: 10,
                    borderRadius: 7,
                    borderWidth: 1,
                    borderColor: active() ? C.accent : C.border,
                    backgroundColor: active() ? C.bg : "transparent",
                    alignItems: "center",
                    justifyContent: "center",
                    boxShadow: active() ? "0 1px 2px rgba(0,0,0,0.06)" : "none",
                  }}
                >
                  <Text style={{ fontFamily: MONO, fontSize: 11.5, fontWeight: active() ? "600" : "400", color: active() ? C.text : C.text2 }}>
                    {m()}
                  </Text>
                </View>
              );
            }}
          </Each>
        </View>
      ) : null}
      <View style={{ height: 1, backgroundColor: C.border, marginHorizontal: 16 }} />
    </View>
  );
}

function SwitchRow(props: {
  title: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  last?: boolean;
}) {
  return (
    <SettingRow title={props.title} last={props.last}>
      <Switch checked={props.checked} onChange={props.onChange} />
    </SettingRow>
  );
}

function SliderRow(props: {
  title: string;
  valueLabel: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (val: number) => void;
  last?: boolean;
}) {
  return (
    <View>
      <View style={{ paddingHorizontal: 16, paddingVertical: 13, gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text }}>
            {props.title}
          </Text>
          <Text style={{ fontFamily: MONO, fontSize: 12, fontWeight: "600", color: C.text2, fontVariant: ["tabular-nums"] }}>
            {props.valueLabel}
          </Text>
        </View>
        <Slider
          value={props.value}
          min={props.min}
          max={props.max}
          step={props.step}
          onChange={(v) => props.onChange(Array.isArray(v) ? v[0] : v)}
        />
      </View>
      {props.last ? null : <View style={{ height: 1, backgroundColor: C.border, marginHorizontal: 16 }} />}
    </View>
  );
}
