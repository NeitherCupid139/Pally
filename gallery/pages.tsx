// [INPUT]: 依赖 nsgo 运行时（signal/Each/Scroll/setColorScheme/token）、../mavis/components 的 Sidebar/NewTaskStage/TopBar/ChatFlow/WorkspacePanel/RightSidebar/WorkspaceViews、../editor 的 SettingsPage/Onboarding/settings/git/theme、../mavis/data 的 SESSIONS、../mavis/task 的 DEFAULT_PROJECTS/TaskContext、../components/ui 的 Button/Composer/Icon/toastManager
// [OUTPUT]: 导出 NewTaskPage、ProjectPage、PluginsPage、SchedulesPage、LibraryPage、RemotePage、InboxPage、SettingsGalleryPage、OnboardingGalleryPage 九个整页演示组件
// [POS]: 画廊“页面”段的组合页。覆盖侧栏全部导航与系统级页面，均直接复用 Mavis 与 Editor 同源组件。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, setColorScheme, signal, Text, token, View, type JSX } from "nsgo";
import { ChatFlow, type ChatSentMessage } from "../mavis/components/ChatFlow";
import { NewTaskStage } from "../mavis/components/NewTaskStage";
import { RightSidebar, type RightTool } from "../mavis/components/RightSidebar";
import { Sidebar } from "../mavis/components/Sidebar";
import { TopBar } from "../mavis/components/TopBar";
import { WorkspacePanel } from "../mavis/components/WorkspacePanel";
import { InboxView, LibraryView, PluginsView, RemoteView, SchedulesView } from "../mavis/components/WorkspaceViews";
import { Onboarding } from "../editor/components/Onboarding";
import { SettingsPage as EditorSettingsPage } from "../editor/components/SettingsPage";
import { fetchAgents, fetchGitStatus, runtimeInfoOf, workspaceRootOf, type AgentInfo } from "../editor/git";
import { DEFAULT_SETTINGS, type EditorSettings } from "../editor/settings";
import type { SettingsSection } from "../editor/theme";
import { SESSIONS, type SessionItem } from "../mavis/data";
import { DEFAULT_PROJECTS, type TaskContext } from "../mavis/task";
import { C } from "../mavis/theme";
import { Button } from "../components/ui/button";
import { Composer } from "../components/ui/composer";
import { Icon } from "../components/ui/icon";
import { toastManager } from "../components/ui/toast";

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
    <View class="flex h-full min-h-0 min-w-0 flex-1 flex-row">
      <Sidebar
        open={sidebarOpen()}
        onCollapse={() => sidebarOpen.set(false)}
        onNewTask={newTask}
        activeId={active()}
        onSelect={(id) => active.set(id)}
      />
      <View class="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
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
  );
}

export function ProjectPage() {
  const sessions = signal<SessionItem[]>(SESSIONS);
  const sidebarOpen = signal(true);
  const panelOpen = signal(false);
  const rightInitialTool = signal<RightTool | null>(null);
  const rightFocus = signal<{ tool: RightTool; seq: number } | null>(null);
  let rightFocusSeq = 0;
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
    <View class="flex h-full min-h-0 min-w-0 flex-1 flex-row" style={{ backgroundColor: C.bg }}>
      <Sidebar
        open={sidebarOpen()}
        onCollapse={() => sidebarOpen.set(false)}
        onNewTask={() => {
          draft.set("");
          active.set("new-task");
        }}
        sessions={sessions()}
        activeId={active()}
        onSelect={(id) => active.set(id)}
      />
      <View class="relative flex min-h-0 min-w-0 flex-1 flex-col" style={{ backgroundColor: C.bg }}>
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
              avoidTitleBar={false}
            />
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
              <WorkspacePanel />
            </View>
          </View>
        )}
      </View>
      {panelOpen() && active() !== "new-task" ? (
        <RightSidebar
          initialTool={rightInitialTool()}
          focusRequest={rightFocus()}
          onClose={() => panelOpen.set(false)}
        />
      ) : null}
    </View>
  );
}

function SidebarShell(props: { initialActive: string; children: () => JSX.Element }) {
  const sidebarOpen = signal(true);
  const active = signal(props.initialActive);
  return (
    <View class="flex h-full min-h-0 min-w-0 flex-1 flex-row bg-background">
      <Sidebar
        open={sidebarOpen()}
        onCollapse={() => sidebarOpen.set(false)}
        onNewTask={() => active.set("new-task")}
        activeId={active()}
        onSelect={(id) => active.set(id)}
      />
      <View class="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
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

export function SettingsGalleryPage() {
  const settings = signal<EditorSettings>(DEFAULT_SETTINGS);
  const section = signal<SettingsSection>("appearance");
  const agents = signal<AgentInfo[]>([]);
  const gitBranch = signal("main");
  const changedCount = signal(0);

  void fetchAgents().then((list) => agents.set(list));
  void fetchGitStatus().then((st) => {
    if (st.branch) gitBranch.set(st.branch);
    changedCount.set(st.changes.length);
  });

  const applySettings = (next: EditorSettings) => {
    settings.set(next);
    if (next.appearance.theme === "dark" || next.appearance.theme === "light") {
      setColorScheme(next.appearance.theme);
    }
  };

  return (
    <SidebarShell initialActive="settings">
      {() => (
        <EditorSettingsPage
          settings={settings()}
          section={section()}
          onSection={(s) => section.set(s)}
          onChange={applySettings}
          workspaceRoot={workspaceRootOf()}
          runtimeInfo={runtimeInfoOf()}
          agents={agents()}
          gitBranch={gitBranch()}
          changedCount={changedCount()}
          onFormatActive={() => toastManager.info("已触发格式化")}
          onSaveActive={() => toastManager.success("已保存当前配置")}
          onResetSettings={() => applySettings(DEFAULT_SETTINGS)}
          onRerunOnboarding={() => toastManager.info("请切至 Onboarding 页预览引导")}
          onOpenAiPanel={() => section.set("ai")}
          onOpenGit={() => section.set("git")}
        />
      )}
    </SidebarShell>
  );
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
