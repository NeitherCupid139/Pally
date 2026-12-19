// [INPUT]: 依赖 nsgo 的 signal/token/View、nsgo/base 的 ResizablePanelGroup/ResizablePanel、nsgo/desktop 的 titleBar、components/ui 的 Button/CommandPalette/Icon、./workbench、./components 的 Sidebar/TopBar/VoiceChatStage/PracticeViews/RightSidebar/WorkspaceViews、./data 的会话与对话记录、./theme 的 C
// [OUTPUT]: 导出 MavisApp（口语对话语音助手主工作台：双模语音/文字聊天流 + 练习组 场景/词本/复盘 + 默认收起的提词与对照抽屉）
// [POS]: mavis/ 的页面入口。由根 App.tsx 挂载为默认首屏；已彻底脱离 editor/、终端与 ADE 工程视图。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, token, View } from "nsgo";
import { ResizablePanel, ResizablePanelGroup } from "nsgo/base";
import { titleBar } from "nsgo/desktop";
import { Button } from "../components/ui/button";
import { CommandPalette, type CommandEntryItem } from "../components/ui/command";
import { Icon } from "../components/ui/icon";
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

  const startNewChat = () => {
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

  const sendMessage = (text: string, kind: "voice" | "text") => {
    const convId = activeId();
    appendMessage(convId, {
      id: `m-${++msgSeq}`,
      role: "user",
      kind,
      duration: kind === "voice" ? "0:04" : undefined,
      time: nowLabel(),
      text,
    });
    appendMessage(convId, {
      id: `m-${++msgSeq}`,
      role: "assistant",
      kind: "voice",
      duration: "0:05",
      time: nowLabel(),
      text: "Nice! That's easy to understand. Tell me a little more about how your day went.",
      translation: "很棒！意思很清楚。再多跟我聊聊你今天过得怎么样吧。",
    });
  };

  const handleToggleListening = () => {
    if (wb.voiceState() === "listening") {
      wb.voiceState.set("idle");
      sendMessage("Today I went to the cafe and had an iced 커피.", "voice");
      return;
    }
    wb.voiceState.set("listening");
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
      />

      <ResizablePanelGroup
        axis="horizontal"
        handleAccessibilityLabel="调整提词抽屉宽度"
        style={{ flexGrow: 1, flexBasis: 0, minHeight: 0, minWidth: 0 }}
        handleStyle={{ width: 6, backgroundColor: "transparent" }}
        handleThumbStyle={{ width: 3, height: 32, borderRadius: 2, backgroundColor: C.border }}
      >
        <ResizablePanel
          minSize={360}
          style={{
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
            style={{
              flex: 1,
              minHeight: 0,
              minWidth: 0,
              flexDirection: "column",
              position: "relative",
              backgroundColor: C.bg,
              borderRadius: 12,
              borderWidth: 0.5,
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
                  inputMode={wb.inputMode()}
                  onToggleInputMode={wb.toggleInputMode}
                  rightOpen={wb.rightOpen()}
                  onToggleRight={() => wb.rightOpen.set(!wb.rightOpen())}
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
        </ResizablePanel>

        {wb.rightOpen() && !isNav() ? (
          <ResizablePanel defaultSize={320} minSize={260} maxSize={440}>
            <RightSidebar
              dragRegion
              workbench={wb}
              messages={activeMessages()}
            />
          </ResizablePanel>
        ) : null}
      </ResizablePanelGroup>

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
  );
}
