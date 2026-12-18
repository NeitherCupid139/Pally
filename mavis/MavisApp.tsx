// [INPUT]: 依赖 nsgo 的 signal/View、./components 的 Sidebar/TopBar/ChatFlow/WorkspacePanel、./data 的会话列表、./theme 的 C
// [OUTPUT]: 导出 MavisApp（MiniMax Code 对话页 1:1 复刻：左侧任务导航 + 顶栏 + 会话流与输入区 + 右上工作区浮层）
// [POS]: mavis/ 的页面入口。由根 App.tsx 挂载为默认首屏；持有当前任务、输入草稿、已发送消息与工作区面板开关状态。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, View } from "nsgo";
import { ChatFlow } from "./components/ChatFlow";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { WorkspacePanel } from "./components/WorkspacePanel";
import { SESSIONS } from "./data";
import { C } from "./theme";

export function MavisApp() {
  const activeId = signal("need-summary");
  const panelOpen = signal(true);
  const draft = signal("");
  const sent = signal<{ id: number; text: string }[]>([]);
  let seq = 0;

  const activeTitle = () => SESSIONS.find((s) => s.id === activeId())?.title ?? "Need summary";

  const send = () => {
    const text = draft().trim();
    if (!text) return;
    draft.set("");
    sent.update((list) => [...list, { id: ++seq, text }]);
  };

  return (
    <View
      style={{
        width: "100%",
        height: "100%",
        flexDirection: "row",
        backgroundColor: C.bg,
        overflow: "hidden",
      }}
    >
      <Sidebar sessions={SESSIONS} activeId={activeId()} onSelect={(id) => activeId.set(id)} />

      <View
        style={{
          flex: 1,
          minWidth: 0,
          height: "100%",
          flexDirection: "column",
          backgroundColor: C.bg,
        }}
      >
        <TopBar
          title={activeTitle()}
          panelOpen={panelOpen()}
          onTogglePanel={() => panelOpen.set(!panelOpen())}
        />
        <View style={{ flex: 1, minHeight: 0, position: "relative", flexDirection: "column" }}>
          <ChatFlow
            sent={sent()}
            draft={draft()}
            onDraft={(v) => draft.set(v)}
            onSend={send}
          />
          {panelOpen() ? <WorkspacePanel /> : null}
        </View>
      </View>
    </View>
  );
}
