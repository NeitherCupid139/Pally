// [INPUT]: 依赖 nsgo 的 Scroll/signal/Text/token/View、nsgo/base 的 ResizablePanelGroup/ResizablePanel、nsgo/desktop 的 titleBar、components/ui 的 Button/CommandPalette/Icon、./workbench、./components 的 Sidebar/TopBar/ChatFlow/Composer/NewTaskStage/WorkspacePanel/RightSidebar/BottomPanel/WorkspaceViews、./data 的会话列表、./task 的 DEFAULT_PROJECTS/TaskContext/dispatchTask、./theme 的 C/MONO
// [OUTPUT]: 导出 MavisApp（MiniMax Code 对话页：画廊同源 Sidebar + 中栏标签页 + 常驻待办与分支胶囊 + 底部多开终端栏 + 可拖拽调宽/分屏全高右侧边栏）
// [POS]: mavis/ 的页面入口。由根 App.tsx 挂载为默认首屏；根容器与左右侧栏统一使用 sidebar 背景令牌，中栏以圆角白卡上下留白（8px）嵌入其中，通过 Workbench 统一持有中/右/底三区标签、分屏与面板尺寸状态。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { ResizablePanel, ResizablePanelGroup } from "nsgo/base";
import { titleBar } from "nsgo/desktop";
import { Button } from "../components/ui/button";
import { CommandPalette, type CommandEntryItem } from "../components/ui/command";
import { Icon } from "../components/ui/icon";
import { BottomPanel } from "./components/BottomPanel";
import { ChatFlow } from "./components/ChatFlow";
import { Composer } from "./components/Composer";
import { NewTaskStage } from "./components/NewTaskStage";
import { RightSidebar } from "./components/RightSidebar";
import { Sidebar } from "./components/Sidebar";
import { TopBar } from "./components/TopBar";
import { WorkspacePanel } from "./components/WorkspacePanel";
import { InboxView, LibraryView, PluginsView, RemoteView, SchedulesView } from "./components/WorkspaceViews";
import { SESSIONS, type SessionItem } from "./data";
import { DEFAULT_PROJECTS, dispatchTask, type TaskContext } from "./task";
import { C, MONO } from "./theme";
import { createWorkbench } from "./workbench";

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
  const wb = createWorkbench();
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
        onNewTask={newTask}
        sessions={sessions()}
        activeId={activeId()}
        onSelect={(id) => activeId.set(id)}
      />

      <ResizablePanelGroup
        axis="horizontal"
        handleAccessibilityLabel="调整右侧栏宽度"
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
            paddingTop: 10,
            paddingBottom: 10,
            paddingLeft: 10,
            paddingRight: wb.rightOpen() && !isNewTask() && !activeId().startsWith("nav:") ? 4 : 10,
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
                tabs={wb.centerTabs()}
                activeTabId={wb.activeCenterId()}
                onSelectTab={(id) => wb.focusTab("center", id)}
                onCloseTab={(id) => wb.closeTab("center", id)}
                onMoveTabToRight={(id) => wb.moveTab(id, "center", "right")}
                sidebarOpen={sidebarOpen()}
                onToggleSidebar={() => sidebarOpen.set(!sidebarOpen())}
                bottomOpen={wb.bottomOpen()}
                onToggleBottom={() => wb.bottomOpen.set(true)}
                rightOpen={wb.rightOpen()}
                onToggleRight={() => wb.rightOpen.set(true)}
              />
              <ResizablePanelGroup
                axis="vertical"
                handleAccessibilityLabel="调整底部栏高度"
                style={{ flexGrow: 1, flexBasis: 0, minHeight: 0, minWidth: 0 }}
                handleStyle={{ height: 5, backgroundColor: "transparent" }}
                handleThumbStyle={{ width: 32, height: 3, borderRadius: 2, backgroundColor: C.border }}
              >
                <ResizablePanel minSize={180} style={{ flexDirection: "column", minWidth: 0, minHeight: 0 }}>
                  {(() => {
                    const tab = wb.centerTabs().find((t) => t.id === wb.activeCenterId());
                    if (tab && tab.kind !== "chat") {
                      return (
                        <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 16 }}>
                          <Text style={{ fontFamily: MONO, fontSize: 12, lineHeight: 20, color: C.text }}>
                            {tab.body ?? ""}
                          </Text>
                        </Scroll>
                      );
                    }
                    if (activeTaskMessages()) {
                      return (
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
                          <WorkspacePanel branch={branch()} onOpenGit={() => wb.openRightTool("git")} />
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
                      );
                    }
                    return (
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
                        <WorkspacePanel branch={branch()} onOpenGit={() => wb.openRightTool("git")} />
                      </View>
                    );
                  })()}
                </ResizablePanel>

                <ResizablePanel
                  size={wb.bottomHeight()}
                  minSize={120}
                  maxSize={460}
                  visible={wb.bottomOpen()}
                  onResize={({ size }) => wb.bottomHeight.set(size)}
                  style={{ flexDirection: "column", minWidth: 0, minHeight: 0 }}
                >
                  <BottomPanel workbench={wb} />
                </ResizablePanel>
              </ResizablePanelGroup>
            </View>
          )}
          </View>
        </ResizablePanel>

        <ResizablePanel
          size={wb.rightWidth()}
          minSize={260}
          maxSize={720}
          visible={wb.rightOpen() && !isNewTask() && !activeId().startsWith("nav:")}
          onResize={({ size }) => wb.rightWidth.set(size)}
          style={{ flexDirection: "column", minWidth: 0, minHeight: 0 }}
        >
          <RightSidebar dragRegion workbench={wb} />
        </ResizablePanel>
      </ResizablePanelGroup>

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
