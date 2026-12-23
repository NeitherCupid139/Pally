// [INPUT]: 依赖 nsgo 的 signal/token/View、nsgo/desktop 的 titleBar、components/ui 的 Button/CommandPalette/Icon/dismissInputFocus/toastManager、./workbench、./voiceClient 的录音/ASR/对话/TTS/播放控制、./components 的 Sidebar/TopBar/VoiceChatStage/PracticeViews/RightSidebar/WorkspaceViews、./data 的会话与对话记录、./theme 的 C
// [OUTPUT]: 导出 MavisApp（口语对话语音助手主工作台：真实双模语音/文字聊天流 + 练习组 场景/词本/复盘 + 默认收起的提词与对照抽屉）
// [POS]: mavis/ 的页面入口，由根 App.tsx 挂载为默认首屏。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, token, View } from "nsgo";
import { titleBar } from "nsgo/desktop";
import { Button } from "../components/ui/button";
import { CommandPalette, type CommandEntryItem } from "../components/ui/command";
import { Icon } from "../components/ui/icon";
import { dismissInputFocus } from "../components/ui/input";
import { ToastProvider, toastManager } from "../components/ui/toast";
import { ReviewView, ScenariosView, VocabView } from "./components/PracticeViews";
import { RightSidebar } from "./components/RightSidebar";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { VoiceChatStage } from "./components/VoiceChatStage";
import { InboxView } from "./components/WorkspaceViews";
import {
  CONVERSATIONS,
  SESSIONS,
  type ConversationMessage,
  type ScenarioPreset,
  type SessionItem,
} from "./data";
import { C } from "./theme";
import {
  errMessage,
  formatDurationMs,
  playAudioURI,
  pollRealtimeEvents,
  sendChat,
  startRealtimeSession,
  startRecording,
  stopAudioPlayback,
  stopRealtimeSession,
  stopRecordingAndTranscribe,
  synthesizingAudioId,
  synthesizeSpeech,
} from "./voiceClient";
import { createWorkbench } from "./workbench";

function nowLabel(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function MavisApp() {
  const sessions = signal<SessionItem[]>(SESSIONS);
  const activeId = signal("cafe-order");
  const sidebarOpen = signal(true);
  const paletteOpen = signal(false);
  const conversations = signal<Record<string, ConversationMessage[]>>(CONVERSATIONS);
  const wb = createWorkbench();
  let msgSeq = 100;
  let convSeq = 1;
  let liveTimer: ReturnType<typeof setInterval> | null = null;
  let activeTurnSeq = 0;

  const stopLiveLoop = () => {
    if (liveTimer) {
      clearInterval(liveTimer);
      liveTimer = null;
    }
    stopRealtimeSession();
    wb.liveActive.set(false);
    wb.liveTranscript.set("");
    if (wb.voiceState() === "listening") {
      wb.voiceState.set("idle");
    }
  };

  const isNav = () => activeId().startsWith("nav:");
  const activeSession = () => sessions().find((s) => s.id === activeId()) ?? null;
  const activeMessages = (): ConversationMessage[] => conversations()[activeId()] ?? [];

  const paletteItems = (): CommandEntryItem[] =>
    sessions().map((s) => ({
      id: s.id,
      label: s.title,
      icon: s.icon === "voice" ? "audio-lines" : "message-circle",
      group: "对话",
    }));

  const appendMessage = (convId: string, msg: ConversationMessage) => {
    conversations.update((map) => ({
      ...map,
      [convId]: [...(map[convId] ?? []), msg],
    }));
  };

  const patchMessage = (convId: string, msgId: string, patch: Partial<ConversationMessage>) => {
    conversations.update((map) => ({
      ...map,
      [convId]: (map[convId] ?? []).map((m) => (m.id === msgId ? { ...m, ...patch } : m)),
    }));
  };

  const synthesizeAndPlay = async (convId: string, msgId: string, text: string, turnId?: number) => {
    const cfg = wb.voiceConfig();
    if (turnId !== undefined && turnId !== activeTurnSeq) return;
    wb.voiceState.set("speaking");
    synthesizingAudioId.set(msgId);
    try {
      const sp = await synthesizeSpeech(text, cfg.ttsVoice, cfg.ttsSpeed);
      if (synthesizingAudioId() === msgId) synthesizingAudioId.set(null);
      patchMessage(convId, msgId, {
        audioURI: sp.audioURI,
        ...(sp.durationMs && sp.durationMs > 0 ? { duration: formatDurationMs(sp.durationMs) } : {}),
      });
      if (turnId !== undefined && turnId !== activeTurnSeq) return;
      await playAudioURI(msgId, sp.audioURI, {
        rate: cfg.ttsMode === "local" ? cfg.ttsSpeed : 1,
        onEnded: () => {
          if (wb.voiceState() === "speaking") wb.voiceState.set("idle");
        },
      });
    } catch (err) {
      if (synthesizingAudioId() === msgId) synthesizingAudioId.set(null);
      if (wb.voiceState() === "speaking") wb.voiceState.set("idle");
      toastManager.error(errMessage(err));
    }
  };

  const startNewChat = () => {
    stopAudioPlayback();
    const id = `conv-${++convSeq}`;
    const item: SessionItem = {
      id,
      title: "新的自由对话",
      icon: "voice",
      group: "today",
      lang: "en-ko",
    };
    sessions.update((list) => [item, ...list]);
    conversations.update((map) => ({
      ...map,
      [id]: [
        {
          id: `m-${++msgSeq}`,
          role: "assistant",
          kind: "voice",
          duration: "0:04",
          time: nowLabel(),
          text: "Hey! What would you like to talk about today? We can mix in some Korean words too.",
          translation: "嗨！今天想聊点什么？我们也可以穿插一点韩语词。",
        },
      ],
    }));
    activeId.set(id);
    wb.voiceState.set("idle");
  };

  const startScenario = (preset: ScenarioPreset) => {
    stopAudioPlayback();
    const id = `sc-${preset.id}-${++convSeq}`;
    sessions.update((list) => [
      { id, title: preset.title, icon: "voice", group: "today", lang: preset.lang },
      ...list,
    ]);
    conversations.update((map) => ({
      ...map,
      [id]: [
        {
          id: `m-${++msgSeq}`,
          role: "assistant",
          kind: "voice",
          duration: "0:05",
          time: nowLabel(),
          text: preset.opener,
          translation: preset.openerZh,
        },
      ],
    }));
    activeId.set(id);
  };

  const runDialogueTurn = async (
    convId: string,
    userText: string,
    kind: "voice" | "text",
    opts?: { audioURI?: string; duration?: string },
  ) => {
    const myTurn = ++activeTurnSeq;
    const userMsgId = `m-${++msgSeq}`;
    const prevMsgs = conversations()[convId] ?? [];
    appendMessage(convId, {
      id: userMsgId,
      role: "user",
      kind,
      duration: opts?.duration,
      audioURI: opts?.audioURI,
      time: nowLabel(),
      text: userText,
    });

    const cfg = wb.voiceConfig();
    const lang = sessions().find((s) => s.id === convId)?.lang ?? "en-ko";
    const history = [...prevMsgs.slice(-12), { role: "user" as const, content: userText }].map((m) => ({
      role: m.role,
      content: "text" in m ? m.text : m.content,
    }));

    wb.voiceState.set("thinking");
    try {
      const res = await sendChat({
        messages: history,
        lang,
        mixKorean: cfg.mixKorean,
        hanja: cfg.hanjaNotes,
      });
      if (res.rewrite) {
        patchMessage(convId, userMsgId, { rewrite: res.rewrite });
      }
      const replyId = `m-${++msgSeq}`;
      appendMessage(convId, {
        id: replyId,
        role: "assistant",
        kind: "voice",
        time: nowLabel(),
        text: res.reply,
        translation: res.translation || undefined,
        vocab: res.vocab && res.vocab.length > 0 ? res.vocab : undefined,
      });
      if (myTurn !== activeTurnSeq) return;
      await synthesizeAndPlay(convId, replyId, res.reply, myTurn);
    } catch (err) {
      if (myTurn === activeTurnSeq) wb.voiceState.set("idle");
      toastManager.error(errMessage(err));
    }
  };

  const handleToggleLive = async () => {
    if (wb.liveActive()) {
      stopLiveLoop();
      return;
    }
    stopAudioPlayback();
    wb.voiceState.set("thinking");
    try {
      await startRealtimeSession();
      wb.liveActive.set(true);
      wb.voiceState.set("idle");
      toastManager.success("已开启实时 VAD（建议佩戴耳机以防回声打断）");
      liveTimer = setInterval(() => {
        const events = pollRealtimeEvents();
        for (const ev of events) {
          if (ev.type === "speech_started") {
            // Barge-in：检测到用户开口，立即打断正在进行的播报与上一轮待播响应
            activeTurnSeq++;
            stopAudioPlayback();
            wb.voiceState.set("listening");
            wb.liveTranscript.set("");
          } else if (ev.type === "delta") {
            wb.liveTranscript.set(wb.liveTranscript() + ev.text);
          } else if (ev.type === "completed") {
            wb.liveTranscript.set("");
            if (ev.text.trim()) {
              void runDialogueTurn(activeId(), ev.text.trim(), "voice");
            }
          } else if (ev.type === "error") {
            toastManager.error(ev.message || "实时语音出错");
          } else if (ev.type === "closed") {
            stopLiveLoop();
          }
        }
      }, 120);
    } catch (err) {
      wb.voiceState.set("idle");
      toastManager.error(errMessage(err));
    }
  };

  const handleToggleListening = async () => {
    if (wb.liveActive()) {
      stopLiveLoop();
      return;
    }
    const convId = activeId();
    const state = wb.voiceState();
    if (state === "thinking") return;
    if (state === "speaking") {
      stopAudioPlayback();
      wb.voiceState.set("idle");
      return;
    }
    if (state === "listening") {
      wb.voiceState.set("thinking");
      try {
        const res = await stopRecordingAndTranscribe();
        const text = res.text.trim();
        if (!text) {
          wb.voiceState.set("idle");
          toastManager.info("没有识别到有效语音，请再试一次");
          return;
        }
        await runDialogueTurn(convId, text, "voice", {
          audioURI: `file://${res.audioPath}`,
          duration: formatDurationMs(res.durationMs),
        });
      } catch (err) {
        wb.voiceState.set("idle");
        toastManager.error(errMessage(err));
      }
      return;
    }
    stopAudioPlayback();
    try {
      await startRecording();
      wb.voiceState.set("listening");
    } catch (err) {
      wb.voiceState.set("idle");
      toastManager.error(errMessage(err));
    }
  };

  const handlePlayMessage = async (msg: ConversationMessage) => {
    const convId = activeId();
    if (msg.audioURI) {
      const cfg = wb.voiceConfig();
      wb.voiceState.set("speaking");
      try {
        await playAudioURI(msg.id, msg.audioURI, {
          rate: cfg.ttsMode === "local" && msg.role === "assistant" ? cfg.ttsSpeed : 1,
          onEnded: () => {
            if (wb.voiceState() === "speaking") wb.voiceState.set("idle");
          },
        });
      } catch (err) {
        if (wb.voiceState() === "speaking") wb.voiceState.set("idle");
        toastManager.error(errMessage(err));
      }
      return;
    }
    if (msg.role === "assistant") {
      await synthesizeAndPlay(convId, msg.id, msg.text);
      return;
    }
    toastManager.info("历史演示语音暂无本地录音");
  };

  const headerSubtitle = () => {
    const s = activeSession();
    if (!s) return undefined;
    const parts: string[] = [];
    if (s.lang === "en-ko") parts.push("英 · 韩混搭");
    else if (s.lang === "en") parts.push("英语");
    if (s.duration) parts.push(s.duration);
    return parts.join(" · ") || undefined;
  };

  return (
    <ToastProvider position="bottom-right">
      <View
        style={{
          width: "100%",
          height: "100%",
          flexDirection: "row",
          backgroundColor: token("sidebar"),
          overflow: "hidden",
        }}
      >
      <Sidebar
        open={sidebarOpen()}
        borderless
        dragRegion
        headerPaddingLeft={8 + titleBar().left}
        onCollapse={() => sidebarOpen.set(false)}
        onSearch={() => paletteOpen.set(true)}
        onNewTask={startNewChat}
        sessions={sessions()}
        activeId={activeId()}
        onSelect={(id) => activeId.set(id)}
        workbench={wb}
      />

      <View
        style={{
          flexGrow: 1,
          flexBasis: 0,
          flexDirection: "column",
          minWidth: 0,
          minHeight: 0,
          position: "relative",
          backgroundColor: "transparent",
          paddingTop: 6,
          paddingBottom: 6,
          paddingLeft: 8,
          paddingRight: wb.rightOpen() && !isNav() ? 4 : 8,
        }}
      >
          <View
            onPressDown={dismissInputFocus}
            style={{
              flex: 1,
              minHeight: 0,
              minWidth: 0,
              flexDirection: "column",
              position: "relative",
              backgroundColor: C.bg,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: C.border,
              overflow: "hidden",
              boxShadow: "0 1px 3px rgba(0,0,0,0.06), 0 1px 2px -1px rgba(0,0,0,0.04)",
            }}
          >
            {isNav() ? (
              <View class="relative flex min-h-0 flex-1 flex-col bg-background">
                {sidebarOpen() ? null : (
                  <View
                    style={{
                      position: "absolute",
                      top: 9,
                      left: titleBar().left + 8,
                      zIndex: 10,
                    }}
                  >
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      accessibilityLabel="展开侧栏"
                      onPress={() => sidebarOpen.set(true)}
                    >
                      <Icon name="panel-left" size={16} color={token("foreground")} />
                    </Button>
                  </View>
                )}
                {activeId() === "nav:scenarios" ? (
                  <ScenariosView onStartScenario={startScenario} />
                ) : activeId() === "nav:vocab" ? (
                  <VocabView />
                ) : activeId() === "nav:review" ? (
                  <ReviewView />
                ) : (
                  <InboxView />
                )}
              </View>
            ) : (
              <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
                <TopBar
                  title={activeSession()?.title ?? "自由对话"}
                  subtitle={headerSubtitle()}
                  sidebarOpen={sidebarOpen()}
                  onToggleSidebar={() => sidebarOpen.set(true)}
                  rightOpen={wb.rightOpen()}
                  onToggleRight={() => wb.rightOpen.set(!wb.rightOpen())}
                />
                <VoiceChatStage
                  messages={activeMessages()}
                  inputMode={wb.inputMode()}
                  voiceState={wb.voiceState()}
                  liveActive={wb.liveActive()}
                  liveTranscript={wb.liveTranscript()}
                  onToggleLive={() => void handleToggleLive()}
                  onToggleInputMode={wb.toggleInputMode}
                  onToggleListening={() => void handleToggleListening()}
                  onSendText={(t) => void runDialogueTurn(activeId(), t, "text")}
                  onOpenRewrite={() => wb.openRightTab("rewrite")}
                  onPlayMessage={handlePlayMessage}
                />
              </View>
            )}
          </View>
      </View>

      <RightSidebar
        open={wb.rightOpen() && !isNav()}
        dragRegion
        workbench={wb}
        messages={activeMessages()}
      />

      <CommandPalette
        open={paletteOpen()}
        onOpenChange={(o) => paletteOpen.set(o)}
        items={paletteItems()}
        onSelect={(item) => {
          activeId.set(item.id);
          paletteOpen.set(false);
        }}
      />
      </View>
    </ToastProvider>
  );
}
