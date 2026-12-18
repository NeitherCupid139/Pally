// [INPUT]: 依赖 nsgo 的 Scroll/signal/Text/token/View、nsgo/desktop 的 titleBar、components/ui 的 Button/CommandPalette/Icon、./components 的 Sidebar/TopBar/ChatFlow/Composer/NewTaskStage/WorkspacePanel/RightSidebar、./data 的会话列表、./task 的 DEFAULT_PROJECTS/TaskContext/dispatchTask、./theme 的 C
// [OUTPUT]: 导出 MavisApp（MiniMax Code 对话页：画廊同源 Sidebar + 全局搜索面板 + 新建任务空态舞台 + 顶栏 + 会话流与常驻待办浮层 + 可展开右侧工作区侧边栏）
// [POS]: mavis/ 的页面入口。由根 App.tsx 挂载为默认首屏；持有侧栏、命令面板、当前任务、项目/分支/模式/模型上下文、输入草稿、新建任务消息流与右侧侧边栏开关状态，并将首条与后续任务通过 TaskContext 调度给本地 Agent 执行引擎。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { titleBar } from "nsgo/desktop";
import { Button } from "../components/ui/button";
import { CommandPalette, type CommandEntryItem } from "../components/ui/command";
import { Icon } from "../components/ui/icon";
import { ChatFlow } from "./components/ChatFlow";
import { Composer } from "./components/Composer";
import { NewTaskStage } from "./components/NewTaskStage";
import { RightSidebar, type RightTool } from "./components/RightSidebar";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { WorkspacePanel } from "./components/WorkspacePanel";
import { InboxView, LibraryView, PluginsView, RemoteView, SchedulesView } from "./components/WorkspaceViews";
import { SESSIONS, type SessionItem } from "./data";
import { DEFAULT_PROJECTS, dispatchTask, type TaskContext } from "./task";
import { C } from "./theme";

interface TaskMessage {
  id: number;
  role: "user" | "assistant";
  text: string;
}

export function MavisApp() {
  const sessions = signal<SessionItem[]>(SESSIONS);
  const activeId = signal("need-summary");
  const sidebarOpen = signal(true);
  const paletteOpen = signal(false);
  const panelOpen = signal(false);
  const rightInitialTool = signal<RightTool | null>(null);
  const rightFocus = signal<{ tool: RightTool; seq: number } | null>(null);
  let rightFocusSeq = 0;
  const projectId = signal(DEFAULT_PROJECTS[0].id);
  const branch = signal(DEFAULT_PROJECTS[0].branches[0]);
  const mode = signal("auto");
  const model = signal("M3.1-Flash");
  const draft = signal("");
  const sent = signal<{ id: number; text: string }[]>([]);
  const taskMessages = signal<Record<string, TaskMessage[]>>({});
  let msgSeq = 0;
  let taskSeq = 0;

  const currentProject = () => DEFAULT_PROJECTS.find((p) => p.id === projectId()) ?? DEFAULT_PROJECTS[0];
  const selectProject = (id: string) => {
    projectId.set(id);
    const next = DEFAULT_PROJECTS.find((p) => p.id === id) ?? DEFAULT_PROJECTS[0];
    branch.set(next.branches[0]);
  };

  const paletteItems = (): CommandEntryItem[] =>
    sessions().map((s) => ({
      id: s.id,
      label: s.title,
      icon: "message-circle",
      group: "任务",
    }));

  const isNewTask = () => activeId() === "new-task";
  const activeTaskMessages = () => taskMessages()[activeId()] ?? null;

  const appendTaskMessage = (taskId: string, role: "user" | "assistant", text: string) => {
    const id = ++msgSeq;
    taskMessages.update((map) => ({
      ...map,
      [taskId]: [...(map[taskId] ?? []), { id, role, text }],
    }));
  };

  const runWithContext = (taskId: string, ctx: TaskContext) => {
    appendTaskMessage(taskId, "user", ctx.prompt);
    void dispatchTask(ctx).then((res) => {
      appendTaskMessage(taskId, "assistant", res.reply);
    });
  };

  const submitNewTask = (ctx: TaskContext) => {
    draft.set("");
    const taskId = `task-${++taskSeq}`;
    const title = ctx.prompt.length > 24 ? `${ctx.prompt.slice(0, 24)}…` : ctx.prompt;
    sessions.update((list) => [{ id: taskId, title, icon: "dot" }, ...list]);
    activeId.set(taskId);
    runWithContext(taskId, ctx);
  };

  const sendInActive = () => {
    const prompt = draft().trim();
    if (!prompt) return;
    draft.set("");
    const currentId = activeId();
    if (taskMessages()[currentId]) {
      const project = currentProject();
      runWithContext(currentId, {
        prompt,
        projectId: project.id,
        projectName: project.name,
        branch: branch(),
        mode: mode(),
        model: model(),
      });
      return;
    }
    sent.update((list) => [...list, { id: ++msgSeq, text: prompt }]);
  };

  const newTask = () => {
    draft.set("");
    activeId.set("new-task");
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
      <Sidebar
        open={sidebarOpen()}
        dragRegion
        headerPaddingLeft={8 + titleBar().left}
        onCollapse={() => sidebarOpen.set(false)}
        onSearch={() => paletteOpen.set(true)}
        onNewTask={newTask}
        sessions={sessions()}
        activeId={activeId()}
        onSelect={(id) => activeId.set(id)}
      />

      <View
        style={{
          flex: 1,
          minWidth: 0,
          height: "100%",
          position: "relative",
          flexDirection: "column",
          backgroundColor: C.bg,
        }}
      >
        {activeId().startsWith("nav:") ? (
          <View class="relative flex min-h-0 flex-1 flex-col bg-background">
            {sidebarOpen() ? null : (
              <View
                style={{
                  position: "absolute",
                  top: 12,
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
            {activeId() === "nav:plugin" ? (
              <PluginsView />
            ) : activeId() === "nav:clock" ? (
              <SchedulesView />
            ) : activeId() === "nav:library" ? (
              <LibraryView />
            ) : activeId() === "nav:remote" ? (
              <RemoteView />
            ) : (
              <InboxView />
            )}
          </View>
        ) : isNewTask() ? (
          <View class="relative flex min-h-0 flex-1 flex-col bg-background">
            {sidebarOpen() ? null : (
              <View
                style={{
                  position: "absolute",
                  top: 12,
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
            <NewTaskStage
              projects={DEFAULT_PROJECTS}
              projectId={projectId()}
              onProjectChange={selectProject}
              branch={branch()}
              onBranchChange={(b) => branch.set(b)}
              mode={mode()}
              onModeChange={(m) => mode.set(m)}
              model={model()}
              onModelChange={(m) => model.set(m)}
              draft={draft()}
              onDraft={(v) => draft.set(v)}
              onSubmit={submitNewTask}
            />
          </View>
        ) : (
          <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
            <TopBar
              branch={branch()}
              sidebarOpen={sidebarOpen()}
              onToggleSidebar={() => sidebarOpen.set(!sidebarOpen())}
              panelOpen={panelOpen()}
              onTogglePanel={() => {
                rightInitialTool.set(null);
                panelOpen.set(true);
              }}
              onOpenGit={() => {
                rightInitialTool.set("git");
                rightFocus.set({ tool: "git", seq: ++rightFocusSeq });
                panelOpen.set(true);
              }}
            />
            {activeTaskMessages() ? (
              <View style={{ flex: 1, minHeight: 0, minWidth: 0, position: "relative", flexDirection: "column" }}>
                <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingBottom: 180 }}>
                  <View class="mx-auto flex w-full max-w-[768px] flex-col gap-4 px-6 py-8">
                    <Each of={activeTaskMessages() ?? []} key={(m) => m.id}>
                      {(m) => (
                        <View class={m().role === "user" ? "flex flex-row justify-end" : "flex flex-row justify-start"}>
                          <View
                            class={
                              m().role === "user"
                                ? "max-w-[80%] rounded-2xl rounded-br-md bg-primary px-4 py-2.5"
                                : "max-w-[80%] rounded-2xl rounded-bl-md border border-border bg-card px-4 py-2.5"
                            }
                          >
                            <Text
                              class={
                                m().role === "user" ? "text-sm text-primary-foreground" : "text-sm text-foreground"
                              }
                            >
                              {m().text}
                            </Text>
                          </View>
                        </View>
                      )}
                    </Each>
                  </View>
                </Scroll>
                <WorkspacePanel />
                <Composer
                  draft={draft()}
                  onDraft={(v) => draft.set(v)}
                  onSend={sendInActive}
                  mode={mode()}
                  onModeChange={(m) => mode.set(m)}
                  model={model()}
                  onModelChange={(m) => model.set(m)}
                />
              </View>
            ) : (
              <View style={{ flex: 1, minHeight: 0, minWidth: 0, position: "relative", flexDirection: "column" }}>
                <ChatFlow
                  sent={sent()}
                  draft={draft()}
                  onDraft={(v) => draft.set(v)}
                  onSend={sendInActive}
                  mode={mode()}
                  onModeChange={(m) => mode.set(m)}
                  model={model()}
                  onModelChange={(m) => model.set(m)}
                />
                <WorkspacePanel />
              </View>
            )}
          </View>
        )}
      </View>

      {panelOpen() && !isNewTask() && !activeId().startsWith("nav:") ? (
        <RightSidebar
          dragRegion
          initialTool={rightInitialTool()}
          focusRequest={rightFocus()}
          onClose={() => panelOpen.set(false)}
        />
      ) : null}

      <CommandPalette
        open={paletteOpen()}
        onOpenChange={(o) => paletteOpen.set(o)}
        items={paletteItems()}
        placeholder="搜索任务…"
        onSelect={(id) => activeId.set(id)}
      />
    </View>
  );
}
