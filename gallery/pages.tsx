// [INPUT]: 依赖 nsgo 的 signal/token/View、../mavis/workbench、../mavis/components 的 Sidebar/TopBar/VoiceChatStage/PracticeViews/RightSidebar/WorkspaceViews、../mavis/data 的会话与对话记录
// [OUTPUT]: 导出 NewTaskPage、ProjectPage、InboxPage 整页演示组件（内嵌完整可点击侧栏导航，支持快速切换开始对话、场景、词本、复盘、历史会话与提醒）
// [POS]: 画廊“页面”段的组合页。复用 Mavis 口语对话语音助手同源组件，左侧栏点击任意项均实时切换对应页面或会话。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, token, View } from "nsgo";
import { ReviewView, ScenariosView, VocabView } from "../mavis/components/PracticeViews";
import { RightSidebar } from "../mavis/components/RightSidebar";
import { Sidebar } from "../mavis/components/Sidebar";
import { TopBar } from "../mavis/components/TopBar";
import { VoiceChatStage } from "../mavis/components/VoiceChatStage";
import { InboxView } from "../mavis/components/WorkspaceViews";
import {
  CONVERSATIONS,
  SESSIONS,
  type ConversationMessage,
  type ScenarioPreset,
  type SessionItem,
} from "../mavis/data";
import { C } from "../mavis/theme";
import { createWorkbench } from "../mavis/workbench";

function nowLabel(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function VoiceAppShell(props: { initialActive: string }) {
  const sidebarOpen = signal(true);
  const sessions = signal<SessionItem[]>(SESSIONS);
  const active = signal(props.initialActive);
  const conversations = signal<Record<string, ConversationMessage[]>>(CONVERSATIONS);
  const wb = createWorkbench();
  let msgSeq = 500;
  let convSeq = 10;

  const isNav = () => active().startsWith("nav:");
  const activeSession = () => sessions().find((s) => s.id === active()) ?? null;
  const activeMessages = (): ConversationMessage[] =>
    active() === "new-task" ? [] : (conversations()[active()] ?? []);

  const headerTitle = () =>
    active() === "new-task" ? "新的自由对话" : (activeSession()?.title ?? "自由对话");

  const headerSubtitle = () => {
    if (active() === "new-task") return "英 · 韩混搭";
    const s = activeSession();
    if (!s) return undefined;
    const parts: string[] = [];
    if (s.lang === "en-ko") parts.push("英 · 韩混搭");
    else if (s.lang === "en") parts.push("英语");
    if (s.duration) parts.push(s.duration);
    return parts.join(" · ") || undefined;
  };

  const appendMessage = (convId: string, msg: ConversationMessage) => {
    conversations.update((map) => ({
      ...map,
      [convId]: [...(map[convId] ?? []), msg],
    }));
  };

  const sendMessage = (text: string, kind: "voice" | "text") => {
    let targetId = active();
    if (targetId === "new-task") {
      targetId = `gallery-conv-${++convSeq}`;
      const title = text.length > 16 ? `${text.slice(0, 16)}…` : text;
      sessions.update((list) => [
        { id: targetId, title, icon: "voice", group: "today", lang: "en-ko" },
        ...list,
      ]);
      active.set(targetId);
    }
    appendMessage(targetId, {
      id: `gm-${++msgSeq}`,
      role: "user",
      kind,
      duration: kind === "voice" ? "0:04" : undefined,
      time: nowLabel(),
      text,
    });
    appendMessage(targetId, {
      id: `gm-${++msgSeq}`,
      role: "assistant",
      kind: "voice",
      duration: "0:05",
      time: nowLabel(),
      text: "Nice! That's easy to understand. Tell me a little more about how your day went.",
      translation: "很棒！意思很清楚。再多跟我聊聊你今天过得怎么样吧。",
    });
  };

  const startScenario = (preset: ScenarioPreset) => {
    const id = `gallery-sc-${preset.id}-${++convSeq}`;
    sessions.update((list) => [
      { id, title: preset.title, icon: "voice", group: "today", lang: preset.lang },
      ...list,
    ]);
    conversations.update((map) => ({
      ...map,
      [id]: [
        {
          id: `gm-${++msgSeq}`,
          role: "assistant",
          kind: "voice",
          duration: "0:05",
          time: nowLabel(),
          text: preset.opener,
          translation: preset.openerZh,
        },
      ],
    }));
    active.set(id);
  };

  const handleToggleListening = () => {
    if (wb.voiceState() === "listening") {
      wb.voiceState.set("idle");
      sendMessage("Today I went to the cafe and had an iced 커피.", "voice");
      return;
    }
    wb.voiceState.set("listening");
  };

  return (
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
        onCollapse={() => sidebarOpen.set(false)}
        onNewTask={() => {
          wb.voiceState.set("idle");
          active.set("new-task");
        }}
        sessions={sessions()}
        activeId={active()}
        onSelect={(id) => {
          wb.voiceState.set("idle");
          active.set(id);
        }}
      />
      <View
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          paddingTop: 6,
          paddingBottom: 6,
          paddingLeft: 8,
          paddingRight: wb.rightOpen() && !isNav() ? 4 : 8,
        }}
      >
        <View
          style={{
            flex: 1,
            minHeight: 0,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: C.border,
            backgroundColor: C.bg,
            overflow: "hidden",
            flexDirection: "column",
          }}
        >
          {active() === "nav:scenarios" ? (
            <ScenariosView onStartScenario={startScenario} />
          ) : active() === "nav:vocab" ? (
            <VocabView />
          ) : active() === "nav:review" ? (
            <ReviewView />
          ) : active() === "nav:inbox" ? (
            <InboxView />
          ) : (
            <View class="flex min-h-0 flex-1 flex-col">
              <TopBar
                title={headerTitle()}
                subtitle={headerSubtitle()}
                sidebarOpen={sidebarOpen()}
                onToggleSidebar={() => sidebarOpen.set(true)}
                rightOpen={wb.rightOpen()}
                onToggleRight={() => wb.rightOpen.set(!wb.rightOpen())}
                avoidTitleBar={false}
              />
              <VoiceChatStage
                messages={activeMessages()}
                inputMode={wb.inputMode()}
                voiceState={wb.voiceState()}
                onToggleInputMode={wb.toggleInputMode}
                onToggleListening={handleToggleListening}
                onSendText={(t) => sendMessage(t, "text")}
                onOpenRewrite={() => wb.openRightTab("rewrite")}
              />
            </View>
          )}
        </View>
      </View>
      <RightSidebar
        open={wb.rightOpen() && !isNav()}
        workbench={wb}
        messages={activeMessages()}
      />
    </View>
  );
}

export function NewTaskPage() {
  return <VoiceAppShell initialActive="new-task" />;
}

export function ProjectPage() {
  return <VoiceAppShell initialActive="cafe-order" />;
}

export function InboxPage() {
  return <VoiceAppShell initialActive="nav:inbox" />;
}
