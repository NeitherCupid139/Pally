// [INPUT]: 依赖 nsgo 的 Clipboard/colorScheme/effect/signal/Text/View、components/ui 的 Button/Input/Select/Switch/Tabs/toastManager、../providerIcons、../settingsData、../voiceClient、../theme
// [OUTPUT]: 导出 AISettingsPanel（复刻 Curio 多服务商隔离配置：支持本地/在线双模切换、带品牌图标的可搜索服务商下拉、粘贴/显隐 API Key、自动/手动拉取远端或本地模型与横向芯片、对话偏好开关与连通测试）
// [POS]: mavis/components 的 AI 模型设置面板，由 SettingsDialog 挂载。切换本地/在线或切换服务商均严格隔离并保留各自 Base URL / API Key / Model。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, colorScheme, effect, signal, Text, View } from "nsgo";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Select, type SelectOption } from "../../components/ui/select";
import { Switch } from "../../components/ui/switch";
import { Tabs, TabsList, TabsTab } from "../../components/ui/tabs";
import { toastManager } from "../../components/ui/toast";
import { providerIconUri } from "../providerIcons";
import {
  findPresetByBaseURL,
  findPresetById,
  HTTPS,
  isLocalBaseURL,
  LLM_PRESETS,
  LOCAL_LLM_URL,
} from "../settingsData";
import { C, FONT, MONO } from "../theme";
import {
  checkServiceHealth,
  errMessage,
  getLLMServerStatus,
  startLocalLLMServer,
  stopLocalLLMServer,
  type ServerStatus,
  type ServiceMode,
  type VoiceConfig,
} from "../voiceClient";

function llmServerLabel(st: ServerStatus): string {
  switch (st.state) {
    case "running":
      return `运行中 · PID ${st.pid}`;
    case "external":
      return "已复用外部服务";
    case "starting":
      return st.message || "启动中…";
    case "restarting":
      return st.message || "重启中…";
    case "error":
      return st.message || "异常";
    default:
      return "未启动";
  }
}

export function AISettingsPanel(props: {
  open: boolean;
  active: boolean;
  config: () => VoiceConfig;
  update: (patch: Partial<VoiceConfig>) => void;
  setMode: (mode: ServiceMode) => void;
  selectProvider: (id: string) => void;
  surfaceCardBg: () => string;
  onTestStatusChange?: (status: "idle" | "ok" | "error") => void;
}) {
  const showKey = signal(false);
  const testing = signal(false);
  const testStatus = signal<"idle" | "ok" | "error">("idle");
  const testResult = signal("");
  const fetchedModels = signal<string[]>([]);
  const fetchingModels = signal(false);
  const fetchModelsError = signal("");
  const llmServerBusy = signal(false);
  const llmServerStatus = signal<ServerStatus>(getLLMServerStatus());
  let wasOpen = false;
  let lastAutoFetchKey = "";
  let autoFetchTimer: ReturnType<typeof setTimeout> | null = null;

  const setTestStatus = (s: "idle" | "ok" | "error") => {
    testStatus.set(s);
    props.onTestStatusChange?.(s);
  };

  const cfg = () => props.config();
  const isLocal = () => cfg().llmMode === "local";
  const isLlamaServer = () => isLocal() && activeProviderId() === "llama-server";
  const llmServerRunning = () => {
    const s = llmServerStatus().state;
    return s === "running" || s === "starting" || s === "restarting";
  };

  const toggleLLMServer = async () => {
    if (llmServerBusy()) return;
    const st = llmServerStatus();
    if (st.state === "running" || st.state === "starting" || st.state === "restarting") {
      stopLocalLLMServer();
      setTimeout(() => llmServerStatus.set(getLLMServerStatus()), 300);
      toastManager.info("已停止托管 llama-server");
      return;
    }
    llmServerBusy.set(true);
    llmServerStatus.set({ ...st, state: "starting", message: "正在启动 llama-server…" });
    try {
      const next = await startLocalLLMServer();
      llmServerStatus.set(next);
      if (next.models.length > 0) {
        fetchedModels.set(next.models);
        if (!cfg().llmModel.trim()) props.update({ llmModel: next.models[0] });
      }
      setTestStatus("ok");
      toastManager.success(next.message);
    } catch (err) {
      const msg = errMessage(err);
      llmServerStatus.set(getLLMServerStatus());
      toastManager.error(msg);
    } finally {
      llmServerBusy.set(false);
    }
  };

  const modePresets = () => LLM_PRESETS.filter((p) => p.mode === (isLocal() ? "local" : "api"));

  const activeProviderId = (): string => {
    const c = cfg();
    const list = modePresets();
    if (list.some((p) => p.id === c.llmProviderID)) return c.llmProviderID;
    return findPresetByBaseURL(list, c.llmBaseURL)?.id ?? list[0]?.id ?? "custom";
  };

  const activePreset = () => findPresetById(LLM_PRESETS, activeProviderId()) ?? modePresets()[0] ?? LLM_PRESETS[0];

  const needsApiKey = () => {
    if (isLocal()) return false;
    const preset = activePreset();
    if (!preset.requiresKey) return false;
    return !isLocalBaseURL(cfg().llmBaseURL);
  };

  const providerOptions = (): SelectOption[] => {
    const dark = colorScheme() === "dark";
    return modePresets().map((p) => {
      const uri = providerIconUri(p.id, dark);
      return {
        value: p.id,
        title: p.label,
        iconUri: uri || undefined,
        iconName: uri ? undefined : isLocal() ? "cpu" : "sliders-horizontal",
      };
    });
  };

  const resetFetchState = () => {
    lastAutoFetchKey = "";
    fetchedModels.set([]);
    fetchModelsError.set("");
    setTestStatus("idle");
    testResult.set("");
  };

  const handleSetMode = (m: ServiceMode) => {
    if (m === cfg().llmMode) return;
    props.setMode(m);
    resetFetchState();
  };

  const handleSelectProvider = (id: string) => {
    if (!id || id === activeProviderId()) return;
    props.selectProvider(id);
    resetFetchState();
  };

  const handleFetchModels = async (silent = false) => {
    const base = cfg().llmBaseURL.trim();
    const key = cfg().llmAPIKey.trim();
    if (!base || (needsApiKey() && !key)) {
      if (!silent) fetchModelsError.set(needsApiKey() ? "请先填写 Base URL 与 API Key" : "请先填写 Base URL");
      return;
    }
    fetchingModels.set(true);
    fetchModelsError.set("");
    try {
      const res = await checkServiceHealth(base, isLocal() ? "" : key);
      if (!res.ok) {
        fetchModelsError.set(res.message);
        if (!silent) toastManager.error(res.message);
        return;
      }
      fetchedModels.set(res.models);
      if (res.models.length > 0 && !cfg().llmModel.trim()) {
        props.update({ llmModel: res.models[0] });
      }
      if (!silent) toastManager.success(`已获取 ${res.models.length} 个可用模型`);
    } catch (err) {
      const msg = errMessage(err);
      fetchModelsError.set(msg);
      if (!silent) toastManager.error(msg);
    } finally {
      fetchingModels.set(false);
    }
  };

  effect(() => {
    const isOpen = props.open;
    if (isOpen && !wasOpen) {
      testResult.set("");
      setTestStatus("idle");
      fetchModelsError.set("");
      llmServerStatus.set(getLLMServerStatus());
    }
    wasOpen = isOpen;
  });

  effect(() => {
    if (!props.open || !props.active) {
      if (autoFetchTimer) {
        clearTimeout(autoFetchTimer);
        autoFetchTimer = null;
      }
      return;
    }
    const mode = cfg().llmMode;
    const id = activeProviderId();
    const base = cfg().llmBaseURL.trim();
    const key = cfg().llmAPIKey.trim();
    if (!base) return;
    if (needsApiKey() && key.length < 8) return;
    const sig = `${mode}|${id}|${base}|${key}`;
    if (sig === lastAutoFetchKey) return;
    if (autoFetchTimer) clearTimeout(autoFetchTimer);
    autoFetchTimer = setTimeout(() => {
      lastAutoFetchKey = sig;
      void handleFetchModels(true);
    }, 450);
  });

  const availableModels = () => {
    const remote = fetchedModels();
    let list: string[];
    if (remote.length > 0) {
      const q = cfg().llmModel.trim().toLowerCase();
      const exact = remote.includes(cfg().llmModel.trim());
      const filtered = q && !exact ? remote.filter((m) => m.toLowerCase().includes(q)) : remote;
      list = filtered.length > 0 ? filtered : remote;
    } else {
      list = activePreset().models;
    }
    return list.slice(0, 36);
  };

  const pasteApiKey = async () => {
    try {
      const txt = (await Clipboard.readText()).trim();
      if (!txt) {
        toastManager.info("剪贴板为空");
        return;
      }
      props.update({ llmAPIKey: txt });
      setTestStatus("idle");
      testResult.set("");
      toastManager.success(`已填入 ${activePreset().label} API Key`);
    } catch {
      toastManager.error("无法读取剪贴板");
    }
  };

  const handleTest = async () => {
    const cleanBase = cfg().llmBaseURL.trim();
    const cleanKey = cfg().llmAPIKey.trim();
    const cleanModel = cfg().llmModel.trim();
    if (!cleanBase || !cleanModel || (needsApiKey() && !cleanKey)) {
      setTestStatus("error");
      testResult.set(needsApiKey() ? "请先填写 Base URL、API Key 与模型名称" : "请先填写 Base URL 与模型名称");
      return;
    }
    props.update({ llmBaseURL: cleanBase, llmAPIKey: cleanKey, llmModel: cleanModel });
    testing.set(true);
    setTestStatus("idle");
    testResult.set("");
    try {
      const res = await checkServiceHealth(cleanBase, isLocal() ? "" : cleanKey);
      if (res.ok) {
        setTestStatus("ok");
        testResult.set(res.message || "接口连接正常");
        if (res.models.length > 0) fetchedModels.set(res.models);
        toastManager.success(`${activePreset().label} 连接成功`);
      } else {
        setTestStatus("error");
        testResult.set(res.message);
        toastManager.error(res.message);
      }
    } catch (err) {
      const msg = errMessage(err);
      setTestStatus("error");
      testResult.set(msg);
      toastManager.error(msg);
    } finally {
      testing.set(false);
    }
  };

  const modelHint = () =>
    fetchModelsError()
      ? fetchModelsError()
      : fetchedModels().length > 0
        ? `已获取 ${fetchedModels().length} 个可用模型`
        : "点选预设模型，或点击右侧拉取服务模型";

  const testDescColor = () =>
    testResult() ? (testStatus() === "error" ? C.red : testStatus() === "ok" ? C.success : undefined) : undefined;

  return (
    <View style={{ gap: 16 }}>
      {/* 运行模式与服务商配置 */}
      <View style={{ gap: 8 }}>
        <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text2, paddingLeft: 4 }}>
          接口配置
        </Text>
        <View
          style={{
            borderRadius: 12,
            borderWidth: 1,
            borderColor: C.border,
            backgroundColor: props.surfaceCardBg(),
            overflow: "hidden",
          }}
        >
          <Row title="运行模式" desc={isLocal() ? "本机 OpenAI 兼容推理（llama-server / Ollama / LM Studio）" : "云端 API 服务商，按服务商隔离保存密钥"}>
            <Tabs value={cfg().llmMode} onChange={(v) => handleSetMode(v as ServiceMode)}>
              <TabsList size="sm">
                <TabsTab value="local">本地</TabsTab>
                <TabsTab value="api">在线</TabsTab>
              </TabsList>
            </Tabs>
          </Row>

          <Row title={isLocal() ? "本地推理引擎" : "接口服务商"}>
            <View style={{ width: 260 }}>
              <Select
                searchable
                searchPlaceholder={isLocal() ? "搜索本地引擎..." : "搜索服务商..."}
                items={providerOptions()}
                value={activeProviderId()}
                onChange={(v) => {
                  if (v) handleSelectProvider(v);
                }}
                accessibilityLabel="选择对话模型服务商"
              />
            </View>
          </Row>

          {isLlamaServer() ? (
            <>
              <Row
                title="本地托管服务"
                desc={llmServerLabel(llmServerStatus())}
                descColor={
                  llmServerStatus().state === "error"
                    ? C.red
                    : llmServerStatus().state === "running" || llmServerStatus().state === "external"
                      ? C.success
                      : undefined
                }
              >
                <Button
                  size="sm"
                  variant={llmServerRunning() ? "outline" : "default"}
                  disabled={llmServerBusy()}
                  onPress={() => void toggleLLMServer()}
                >
                  {llmServerBusy() ? "启动中…" : llmServerRunning() ? "停止" : "启动"}
                </Button>
              </Row>

              <Row title="GGUF / HF 模型" desc="本地 .gguf 路径，或 Hugging Face 规格（user/repo:quant）">
                <View style={{ width: 340 }}>
                  <Input
                    value={cfg().llmModelPath}
                    onChange={(v) => props.update({ llmModelPath: v })}
                    placeholder="unsloth/Qwen3.5-0.8B-GGUF:Q8_0 或 ~/models/xxx.gguf"
                  />
                </View>
              </Row>
            </>
          ) : null}

          <Row title="Base URL">
            <View style={{ width: 340 }}>
              <Input
                value={cfg().llmBaseURL}
                onChange={(v) => {
                  props.update({ llmBaseURL: v });
                  setTestStatus("idle");
                }}
                placeholder={activePreset().baseURL || (isLocal() ? LOCAL_LLM_URL : `${HTTPS}api.example.com/v1`)}
              />
            </View>
          </Row>

          {isLocal() ? null : (
            <Row title="API Key">
              <View style={{ width: 340, flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Input
                    masked={!showKey()}
                    value={cfg().llmAPIKey}
                    onChange={(v) => {
                      props.update({ llmAPIKey: v });
                      setTestStatus("idle");
                    }}
                    placeholder={needsApiKey() ? `${activePreset().label} API Key` : "可留空"}
                  />
                </View>
                <Button size="sm" variant="outline" onPress={() => void pasteApiKey()}>
                  粘贴
                </Button>
                <Button size="sm" variant="ghost" onPress={() => showKey.set(!showKey())}>
                  {showKey() ? "隐藏" : "显示"}
                </Button>
              </View>
            </Row>
          )}

          {/* 模型输入行 + 下方整行横向模型列表 */}
          <View>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 20, paddingHorizontal: 16, paddingTop: 13, paddingBottom: availableModels().length > 0 ? 10 : 13 }}>
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Text style={{ fontFamily: FONT, fontSize: 13.5, fontWeight: "600", color: C.text }}>
                  模型
                </Text>
                <Text style={{ fontFamily: fetchModelsError() ? MONO : FONT, fontSize: 11.5, lineHeight: 16, color: fetchModelsError() ? C.red : C.text2 }}>
                  {modelHint()}
                </Text>
              </View>
              <View style={{ width: 340, flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Input
                    value={cfg().llmModel}
                    onChange={(v) => {
                      props.update({ llmModel: v });
                      setTestStatus("idle");
                    }}
                    placeholder={activePreset().model || "输入或点选对话模型..."}
                  />
                </View>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={fetchingModels()}
                  onPress={() => {
                    lastAutoFetchKey = "";
                    void handleFetchModels(false);
                  }}
                >
                  {fetchingModels() ? "获取中..." : "获取模型"}
                </Button>
              </View>
            </View>

            {availableModels().length > 0 ? (
              <View
                style={{
                  paddingHorizontal: 16,
                  paddingBottom: 14,
                  flexDirection: "row",
                  flexWrap: "wrap",
                  gap: 6,
                }}
              >
                <Each of={availableModels()} key={(m) => m}>
                  {(m) => {
                    const active = () => cfg().llmModel.trim() === m();
                    return (
                      <View
                        role="button"
                        accessibilityLabel={m()}
                        accessibilityState={{ selected: active() }}
                        onPress={() => {
                          props.update({ llmModel: m() });
                          setTestStatus("idle");
                        }}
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
                        <Text
                          style={{
                            fontFamily: MONO,
                            fontSize: 11.5,
                            fontWeight: active() ? "600" : "400",
                            color: active() ? C.text : C.text2,
                          }}
                        >
                          {m()}
                        </Text>
                      </View>
                    );
                  }}
                </Each>
              </View>
            ) : null}
          </View>
        </View>
      </View>

      {/* 对话教学偏好 */}
      <View style={{ gap: 8 }}>
        <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text2, paddingLeft: 4 }}>
          对话偏好
        </Text>
        <View
          style={{
            borderRadius: 12,
            borderWidth: 1,
            borderColor: C.border,
            backgroundColor: props.surfaceCardBg(),
            overflow: "hidden",
          }}
        >
          <Row title="英韩混搭练习">
            <Switch checked={cfg().mixKorean} onChange={(v) => props.update({ mixKorean: v })} />
          </Row>
          <Row title="汉字词繁体注记" last>
            <Switch checked={cfg().hanjaNotes} onChange={(v) => props.update({ hanjaNotes: v })} />
          </Row>
        </View>
      </View>

      {/* 连通测试 */}
      <View style={{ gap: 8 }}>
        <Text style={{ fontFamily: FONT, fontSize: 12.5, fontWeight: "600", color: C.text2, paddingLeft: 4 }}>
          连通性
        </Text>
        <View
          style={{
            borderRadius: 12,
            borderWidth: 1,
            borderColor: C.border,
            backgroundColor: props.surfaceCardBg(),
            overflow: "hidden",
          }}
        >
          <Row title={`测试 ${activePreset().label}`} desc={testResult() || undefined} descColor={testDescColor()} last>
            <Button size="sm" variant="outline" disabled={testing()} onPress={() => void handleTest()}>
              {testing() ? "测试中..." : "测试连接"}
            </Button>
          </Row>
        </View>
      </View>
    </View>
  );
}

function Row(props: {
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
            <Text style={{ fontFamily: MONO, fontSize: 11.5, lineHeight: 16, color: props.descColor ?? C.text2 }}>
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
