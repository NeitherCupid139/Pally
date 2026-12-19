// [INPUT]: 依赖 nsgo 的 signal/token/View、../mavis/workbench、../mavis/components 的 Sidebar/TopBar/VoiceChatStage/PracticeViews/RightSidebar/WorkspaceViews、../mavis/data 的会话与对话记录
// [OUTPUT]: 导出 NewTaskPage、ProjectPage、InboxPage 整页演示组件（已移除 Editor 与 Engineering 页面）
// [POS]: 画廊“页面”段的组合页。复用 Mavis 口语对话语音助手同源组件。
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
} from "../mavis/data";
import { C } from "../mavis/theme";
import { createWorkbench } from "../mavis/workbench";

function SidebarShell(props: {
  initialActive: string;
  children: () => any;
}) {
  const sidebarOpen = signal(true);
  const active = signal(props.initialActive);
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
        sessions={SESSIONS}
        activeId={active()}
        onSelect={(id) => active.set(id)}
      />
      <View
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: 0,
          padding: 8,
        }}
      >
        <View
          style={{
            flex: 1,
            minHeight: 0,
            borderRadius: 12,
            borderWidth: 0.5,
            borderColor: C.border,
            backgroundColor: C.bg,
            overflow: "hidden",
          }}
        >
          {active() === "nav:scenarios" ? (
            <ScenariosView onStartScenario={() => active.set("cafe-order")} />
          ) : active() === "nav:vocab" ? (
            <VocabView />
          ) : active() === "nav:review" ? (
            <ReviewView />
          ) : (
            props.children()
          )}
        </View>
      </View>
    </View>
  );
}

export function NewTaskPage() {
  const wb = createWorkbench();
  const messages = signal<ConversationMessage[]>([]);
  return (
    <SidebarShell initialActive="new-task">
      {() => (
        <View class="flex min-h-0 flex-1 flex-col">
          <TopBar
            title="新的自由对话"
            subtitle="英 · 韩混搭"
            sidebarOpen
            onToggleSidebar={() => {}}
            inputMode={wb.inputMode()}
            onToggleInputMode={wb.toggleInputMode}
            rightOpen={wb.rightOpen()}
            onToggleRight={() => wb.rightOpen.set(!wb.rightOpen())}
            avoidTitleBar={false}
          />
          <VoiceChatStage
            messages={messages()}
            inputMode={wb.inputMode()}
            voiceState={wb.voiceState()}
            onToggleInputMode={wb.toggleInputMode}
            onToggleListening={() => wb.voiceState.set(wb.voiceState() === "listening" ? "idle" : "listening")}
            onSendText={(text) =>
              messages.update((list) => [
                ...list,
                { id: `g-${list.length + 1}`, role: "user", kind: "text", time: "22:00", text },
              ])
            }
          />
        </View>
      )}
    </SidebarShell>
  );
}

export function ProjectPage() {
  const sidebarOpen = signal(true);
  const active = signal("cafe-order");
  const wb = createWorkbench();
  const messages = signal<ConversationMessage[]>(CONVERSATIONS["cafe-order"] ?? []);

  const handleStartScenario = (_preset: ScenarioPreset) => {
    messages.set(CONVERSATIONS["cafe-order"] ?? []);
  };
  void handleStartScenario;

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
        sessions={SESSIONS}
        activeId={active()}
        onSelect={(id) => active.set(id)}
      />
      <View style={{ flex: 1, minWidth: 0, minHeight: 0, padding: 8 }}>
        <View
          style={{
            flex: 1,
            minHeight: 0,
            borderRadius: 12,
            borderWidth: 0.5,
            borderColor: C.border,
            backgroundColor: C.bg,
            overflow: "hidden",
            flexDirection: "column",
          }}
        >
          <TopBar
            title="咖啡店点单闲聊"
            subtitle="英 · 韩混搭 · 06:18"
            sidebarOpen={sidebarOpen()}
            onToggleSidebar={() => sidebarOpen.set(true)}
            inputMode={wb.inputMode()}
            onToggleInputMode={wb.toggleInputMode}
            rightOpen={wb.rightOpen()}
            onToggleRight={() => wb.rightOpen.set(!wb.rightOpen())}
            avoidTitleBar={false}
          />
          <VoiceChatStage
            messages={messages()}
            inputMode={wb.inputMode()}
            voiceState={wb.voiceState()}
            onToggleInputMode={wb.toggleInputMode}
            onToggleListening={() => wb.voiceState.set(wb.voiceState() === "listening" ? "idle" : "listening")}
            onSendText={(text) =>
              messages.update((list) => [
                ...list,
                { id: `p-${list.length + 1}`, role: "user", kind: "text", time: "22:01", text },
              ])
            }
            onOpenRewrite={() => wb.openRightTab("rewrite")}
          />
        </View>
      </View>
      {wb.rightOpen() ? (
        <View style={{ width: 320, flexShrink: 0, height: "100%" }}>
          <RightSidebar workbench={wb} messages={messages()} />
        </View>
      ) : null}
    </View>
  );
}

export function InboxPage() {
  return <SidebarShell initialActive="nav:inbox">{() => <InboxView />}</SidebarShell>;
}
