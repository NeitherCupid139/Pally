// [INPUT]: 依赖 nsgo 运行时（signal/Each/Scroll/setColorScheme/token）、nsgo/base 的 ResizablePanelGroup/ResizablePanel、../mavis/workbench、../mavis/components 的 Sidebar/NewTaskStage/TopBar/ChatFlow/WorkspacePanel/RightSidebar/BottomPanel/WorkspaceViews、../editor 的 Onboarding/settings、../mavis/data 的 SESSIONS、../mavis/task 的 DEFAULT_PROJECTS/TaskContext、../components/ui 的 Button/Composer/Icon/toastManager
// [OUTPUT]: 导出 NewTaskPage、ProjectPage、PluginsPage、SchedulesPage、LibraryPage、RemotePage、InboxPage、OnboardingGalleryPage 八个整页演示组件
// [POS]: 画廊“页面”段的组合页。ProjectPage 配备全标签顶栏、常驻待办+分支胶囊、底部多开终端栏与可拖拽调宽/分屏右侧边栏；均直接复用 Mavis 与 Editor 同源组件。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, setColorScheme, signal, Text, token, View, type JSX } from "nsgo";
import { ResizablePanel, ResizablePanelGroup } from "nsgo/base";
import { BottomPanel } from "../mavis/components/BottomPanel";
import { ChatFlow, type ChatSentMessage } from "../mavis/components/ChatFlow";
import { NewTaskStage } from "../mavis/components/NewTaskStage";
import { RightSidebar } from "../mavis/components/RightSidebar";
import { Sidebar } from "../mavis/components/Sidebar";
import { TopBar } from "../mavis/components/TopBar";
import { WorkspacePanel } from "../mavis/components/WorkspacePanel";
import { InboxView, LibraryView, PluginsView, RemoteView, SchedulesView } from "../mavis/components/WorkspaceViews";
import { createWorkbench } from "../mavis/workbench";
import { Onboarding } from "../editor/components/Onboarding";
import { DEFAULT_SETTINGS, type EditorSettings } from "../editor/settings";
import { SESSIONS, type SessionItem } from "../mavis/data";
import { DEFAULT_PROJECTS, type TaskContext } from "../mavis/task";
import { C, MONO } from "../mavis/theme";
import { Button } from "../components/ui/button";
import { Composer } from "../components/ui/composer";
import { Icon } from "../components/ui/icon";
import { toastManager } from "../components/ui/toast";

const ISLAND_CARD_STYLE = {
  backgroundColor: C.bg,
  borderRadius: 12,
  borderWidth: 0.5,
  borderColor: C.border,
  overflow: "hidden" as const,
  boxShadow: "0 1px 3px rgba(0,0,0,0.06), 0 1px 2px -1px rgba(0,0,0,0.04)",
};

function ExpandButton(props: { open: () => boolean; onOpen: (v: boolean) => void }) {
  return (
    <View class="flex flex-row items-center">
      {props.open() ? null : (
        <Button size="icon-sm" variant="ghost" accessibilityLabel="展开侧栏" onPress={() => props.onOpen(true)}>
          <Icon name="panel-left" size={16} color={token("foreground")} />
        </Button>
      )}
    </View>
  );
}

export function NewTaskPage() {
  const sidebarOpen = signal(true);
  const active = signal("new-task");
  const projectId = signal(DEFAULT_PROJECTS[0].id);
  const branch = signal(DEFAULT_PROJECTS[0].branches[0]);
  const mode = signal("auto");
  const model = signal("M3.1-Flash");
  const draft = signal("");
  const messages = signal<{ id: number; role: "user" | "assistant"; text: string }[]>([]);
  let seq = 0;

  const currentProject = () => DEFAULT_PROJECTS.find((p) => p.id === projectId()) ?? DEFAULT_PROJECTS[0];
  const selectProject = (id: string) => {
    projectId.set(id);
    const next = DEFAULT_PROJECTS.find((p) => p.id === id) ?? DEFAULT_PROJECTS[0];
    branch.set(next.branches[0]);
  };

  const newTask = () => {
    messages.set([]);
    draft.set("");
    active.set("new-task");
  };
  const submitWithContext = (ctx: TaskContext) => {
    draft.set("");
    const id = ++seq;
    messages.update((list) => [...list, { id, role: "user" as const, text: ctx.prompt }]);
    messages.update((list) => [
      ...list,
      {
        id: ++seq,
        role: "assistant" as const,
        text: `已接收 TaskContext（${ctx.projectName} · ${ctx.branch} · ${ctx.mode} · ${ctx.model}）：「${ctx.prompt}」`,
      },
    ]);
  };
  const send = () => {
    const prompt = draft().trim();
    if (!prompt) return;
    const project = currentProject();
    submitWithContext({
      prompt,
      projectId: project.id,
      projectName: project.name,
      branch: branch(),
      mode: mode(),
      model: model(),
    });
  };

  return (
    <View class="flex h-full min-h-0 min-w-0 flex-1 flex-row" style={{ backgroundColor: token("sidebar") }}>
      <Sidebar
        open={sidebarOpen()}
        borderless
        onCollapse={() => sidebarOpen.set(false)}
        onNewTask={newTask}
        activeId={active()}
        onSelect={(id) => active.set(id)}
      />
      <View
        class="relative flex min-h-0 min-w-0 flex-1 flex-col"
        style={{ paddingTop: 10, paddingBottom: 10, paddingLeft: 10, paddingRight: 10 }}
      >
        <View class="relative flex min-h-0 min-w-0 flex-1 flex-col" style={ISLAND_CARD_STYLE}>
        {sidebarOpen() ? null : (
          <View class="absolute left-3 top-3 z-10">
            <ExpandButton open={() => sidebarOpen()} onOpen={(v) => sidebarOpen.set(v)} />
          </View>
        )}
        {messages().length === 0 ? (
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
            onDraft={(t) => draft.set(t)}
            onSubmit={submitWithContext}
          />
        ) : (
          <View class="flex min-h-0 flex-1 flex-col">
            <Scroll class="min-h-0 flex-1">
              <View class="mx-auto flex w-full max-w-[768px] flex-col gap-4 px-6 py-8">
                <Each of={messages()} key={(m) => m.id}>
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
                          class={m().role === "user" ? "text-sm text-primary-foreground" : "text-sm text-foreground"}
                        >
                          {m().text}
                        </Text>
                      </View>
                    </View>
                  )}
                </Each>
              </View>
            </Scroll>
            <View class="flex shrink-0 flex-col items-center px-6 pb-4 pt-2">
              <View class="w-full max-w-[768px]">
                <Composer
                  value={draft()}
                  onChange={(t) => draft.set(t)}
                  mode={mode()}
                  onModeChange={(m) => mode.set(m)}
                  model={model()}
                  onModelChange={(m) => model.set(m)}
                  onSend={send}
                />
              </View>
            </View>
          </View>
        )}
        </View>
      </View>
    </View>
  );
}

export function ProjectPage() {
  const sessions = signal<SessionItem[]>(SESSIONS);
  const sidebarOpen = signal(true);
  const wb = createWorkbench();
  const active = signal("need-summary");
  const projectId = signal(DEFAULT_PROJECTS[0].id);
  const branch = signal(DEFAULT_PROJECTS[0].branches[0]);
  const mode = signal("auto");
  const model = signal("M3.1-Flash");
  const draft = signal("");
  const sent = signal<ChatSentMessage[]>([]);
  let seq = 0;
  let taskSeq = 0;

  const currentProject = () => DEFAULT_PROJECTS.find((p) => p.id === projectId()) ?? DEFAULT_PROJECTS[0];
  const selectProject = (id: string) => {
    projectId.set(id);
    const next = DEFAULT_PROJECTS.find((p) => p.id === id) ?? DEFAULT_PROJECTS[0];
    branch.set(next.branches[0]);
  };

  const sendInChat = () => {
    const prompt = draft().trim();
    if (!prompt) return;
    draft.set("");
    const project = currentProject();
    sent.update((list) => [
      ...list,
      { id: ++seq, role: "user", text: prompt },
      {
        id: ++seq,
        role: "assistant",
        text: `收到（${project.name} · ${branch()} · ${mode()} · ${model()}）：${prompt}`,
      },
    ]);
  };

  const submitNewTask = (ctx: TaskContext) => {
    draft.set("");
    const id = `gallery-task-${++taskSeq}`;
    const title = ctx.prompt.length > 24 ? `${ctx.prompt.slice(0, 24)}…` : ctx.prompt;
    sessions.update((list) => [{ id, title, icon: "dot" }, ...list]);
    active.set(id);
    sent.set([
      { id: ++seq, role: "user", text: ctx.prompt },
      {
        id: ++seq,
        role: "assistant",
        text: `已创建任务（${ctx.projectName} · ${ctx.branch} · ${ctx.mode} · ${ctx.model}）：${ctx.prompt}`,
      },
    ]);
  };

  return (
    <View class="flex h-full min-h-0 min-w-0 flex-1 flex-row" style={{ backgroundColor: token("sidebar") }}>
      <Sidebar
        open={sidebarOpen()}
        borderless
        onCollapse={() => sidebarOpen.set(false)}
        onNewTask={() => {
          draft.set("");
          active.set("new-task");
        }}
        sessions={sessions()}
        activeId={active()}
        onSelect={(id) => active.set(id)}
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
            backgroundColor: "transparent",
            paddingTop: 10,
            paddingBottom: 10,
            paddingLeft: 10,
            paddingRight: wb.rightOpen() && active() !== "new-task" ? 4 : 10,
          }}
        >
          <View class="relative flex min-h-0 min-w-0 flex-1 flex-col" style={ISLAND_CARD_STYLE}>
          {active() === "new-task" ? (
            <View class="relative flex min-h-0 flex-1 flex-col bg-background">
              {sidebarOpen() ? null : (
                <View class="absolute left-3 top-3 z-10">
                  <ExpandButton open={() => sidebarOpen()} onOpen={(v) => sidebarOpen.set(v)} />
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
                onDraft={(t) => draft.set(t)}
                onSubmit={submitNewTask}
              />
            </View>
          ) : (
            <View class="flex min-h-0 flex-1 flex-col">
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
                avoidTitleBar={false}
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
                    if (!tab || tab.kind === "chat") {
                      return (
                        <View class="relative flex min-h-0 min-w-0 flex-1 flex-col">
                          <ChatFlow
                            sent={sent()}
                            draft={draft()}
                            onDraft={(t) => draft.set(t)}
                            onSend={sendInChat}
                            mode={mode()}
                            onModeChange={(m) => mode.set(m)}
                            model={model()}
                            onModelChange={(m) => model.set(m)}
                          />
                          <WorkspacePanel
                            branch={branch()}
                            onOpenGit={() => wb.openRightTool("git")}
                          />
                        </View>
                      );
                    }
                    return (
                      <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 16 }}>
                        <Text style={{ fontFamily: MONO, fontSize: 12, lineHeight: 20, color: C.text }}>
                          {tab.body ?? ""}
                        </Text>
                      </Scroll>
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
          visible={wb.rightOpen() && active() !== "new-task"}
          onResize={({ size }) => wb.rightWidth.set(size)}
          style={{ flexDirection: "column", minWidth: 0, minHeight: 0 }}
        >
          <RightSidebar workbench={wb} />
        </ResizablePanel>
      </ResizablePanelGroup>
    </View>
  );
}

function SidebarShell(props: { initialActive: string; children: () => JSX.Element }) {
  const sidebarOpen = signal(true);
  const active = signal(props.initialActive);
  return (
    <View class="flex h-full min-h-0 min-w-0 flex-1 flex-row" style={{ backgroundColor: token("sidebar") }}>
      <Sidebar
        open={sidebarOpen()}
        borderless
        onCollapse={() => sidebarOpen.set(false)}
        onNewTask={() => active.set("new-task")}
        activeId={active()}
        onSelect={(id) => active.set(id)}
      />
      <View
        class="relative flex min-h-0 min-w-0 flex-1 flex-col"
        style={{ paddingTop: 10, paddingBottom: 10, paddingLeft: 10, paddingRight: 10 }}
      >
        <View class="relative flex min-h-0 min-w-0 flex-1 flex-col" style={ISLAND_CARD_STYLE}>
        {sidebarOpen() ? null : (
          <View class="absolute left-3 top-3 z-10">
            <ExpandButton open={() => sidebarOpen()} onOpen={(v) => sidebarOpen.set(v)} />
          </View>
        )}
        {active() === "nav:plugin" ? (
          <PluginsView />
        ) : active() === "nav:clock" ? (
          <SchedulesView />
        ) : active() === "nav:library" ? (
          <LibraryView />
        ) : active() === "nav:remote" ? (
          <RemoteView />
        ) : active() === "nav:inbox" ? (
          <InboxView />
        ) : (
          props.children()
        )}
        </View>
      </View>
    </View>
  );
}

export function PluginsPage() {
  return <SidebarShell initialActive="nav:plugin">{() => <PluginsView />}</SidebarShell>;
}

export function SchedulesPage() {
  return <SidebarShell initialActive="nav:clock">{() => <SchedulesView />}</SidebarShell>;
}

export function LibraryPage() {
  return <SidebarShell initialActive="nav:library">{() => <LibraryView />}</SidebarShell>;
}

export function RemotePage() {
  return <SidebarShell initialActive="nav:remote">{() => <RemoteView />}</SidebarShell>;
}

export function InboxPage() {
  return <SidebarShell initialActive="nav:inbox">{() => <InboxView />}</SidebarShell>;
}

export function OnboardingGalleryPage() {
  const settings = signal<EditorSettings>(DEFAULT_SETTINGS);
  const done = signal(false);

  const applySettings = (next: EditorSettings) => {
    settings.set(next);
    if (next.appearance.theme === "dark" || next.appearance.theme === "light") {
      setColorScheme(next.appearance.theme);
    }
  };

  return (
    <SidebarShell initialActive="onboarding">
      {() =>
        done() ? (
          <View class="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8">
            <Text class="text-base font-semibold text-foreground">已完成初始引导</Text>
            <Button size="sm" variant="outline" onPress={() => done.set(false)}>
              重新体验引导
            </Button>
          </View>
        ) : (
          <Onboarding
            settings={settings()}
            onChange={applySettings}
            onFinish={() => done.set(true)}
            onOpenSection={(sec) => toastManager.info("定位设置分类", sec)}
          />
        )
      }
    </SidebarShell>
  );
}
